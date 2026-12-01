"""Deepgram voice-chat routes plus retained legacy ElevenLabs voice clients."""

import base64
from datetime import datetime, timezone
from typing import Optional
import httpx
from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.security import get_current_user
from app.models.ai_conversation import AIConversation
from app.models.user import User
from app.services.ai.agent_service import run_agricultural_chat
from app.services.voice.deepgram_service import (
    detect_script_language,
    normalize_language_code,
    resolve_tts_language,
    transcribe_audio_deepgram,
    synthesize_speech_deepgram,
)
from app.services.voice.elevenlabs_service import (
    get_voice_config_status,
    transcribe_audio_scribe,
    synthesize_speech_elevenlabs,
    get_elevenlabs_agent_signed_url,
)

router = APIRouter()


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    language: str = Field(default="en", pattern="^(en|kn)$")


EXTERNAL_CHAT_LANGUAGES = {
    "ar": "arabic",
    "as": "assamese",
    "bg": "bulgarian",
    "brx": "bodo",
    "ca": "catalan",
    "zh": "chinese",
    "hr": "croatian",
    "cs": "czech",
    "da": "danish",
    "nl": "dutch",
    "en": "english",
    "et": "estonian",
    "fi": "finnish",
    "fr": "french",
    "de": "german",
    "el": "greek",
    "hi": "hindi",
    "bn": "bengali",
    "gu": "gujarati",
    "hu": "hungarian",
    "id": "indonesian",
    "it": "italian",
    "ja": "japanese",
    "ks": "kashmiri",
    "kn": "kannada",
    "ko": "korean",
    "kok": "konkani",
    "lv": "latvian",
    "lt": "lithuanian",
    "ms": "malay",
    "ml": "malayalam",
    "mr": "marathi",
    "ne": "nepali",
    "no": "norwegian",
    "or": "odia",
    "pa": "punjabi",
    "pl": "polish",
    "pt": "portuguese",
    "ro": "romanian",
    "ru": "russian",
    "sk": "slovak",
    "sl": "slovenian",
    "es": "spanish",
    "sv": "swedish",
    "sat": "santali",
    "sd": "sindhi",
    "tl": "tagalog",
    "ta": "tamil",
    "te": "telugu",
    "tr": "turkish",
    "uk": "ukrainian",
    "ur": "urdu",
    "vi": "vietnamese",
}


def _external_chat_language(language: Optional[str]) -> str:
    """The configured chat service expects language names, not language codes."""
    code = normalize_language_code(language)
    if not code:
        return "auto"
    return EXTERNAL_CHAT_LANGUAGES.get(code, "auto")


async def _request_external_chat(text: str, language: str = "auto") -> dict:
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                settings.VOICE_CHAT_API_URL,
                json={"text": text, "language": language},
                headers={
                    "Accept": "application/json",
                    "ngrok-skip-browser-warning": "true",
                },
            )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="The external voice-chat service timed out.")
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not connect to the external voice-chat service: {exc}",
        )

    if response.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"External voice-chat service returned HTTP {response.status_code}: {response.text[:400]}",
        )
    try:
        chat_result = response.json()
    except ValueError:
        raise HTTPException(status_code=502, detail="External voice-chat service returned invalid JSON.")
    if isinstance(chat_result, dict) and isinstance(chat_result.get("error"), str) and not isinstance(chat_result.get("reply"), str):
        raise HTTPException(status_code=502, detail=chat_result["error"])
    if not isinstance(chat_result, dict) or not isinstance(chat_result.get("reply"), str):
        raise HTTPException(
            status_code=502,
            detail="External voice-chat response must contain a text 'reply' field.",
        )
    if not chat_result["reply"].strip():
        raise HTTPException(status_code=502, detail="External voice-chat service returned an empty reply.")
    return chat_result


@router.get("/status")
async def voice_status(current_user: User = Depends(get_current_user)):
    """Check ElevenLabs configuration status safely."""
    return get_voice_config_status()


@router.post("/transcribe")
async def transcribe_voice(
    audio: UploadFile = File(...),
    language: str = Form("en"),
    current_user: User = Depends(get_current_user),
):
    """Transcribe spoken English or Kannada audio using ElevenLabs Scribe."""
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    return await transcribe_audio_scribe(
        audio_bytes=audio_bytes,
        filename=audio.filename or "recording.webm",
        content_type=audio.content_type or "audio/webm",
        language=language if language in ("en", "kn") else "en",
    )


@router.post("/synthesize")
async def synthesize_voice(
    payload: SynthesizeRequest,
    current_user: User = Depends(get_current_user),
):
    """Generate spoken audio from text using ElevenLabs multilingual voice."""
    audio_bytes = await synthesize_speech_elevenlabs(payload.text, payload.language)
    return Response(content=audio_bytes, media_type="audio/mpeg")


@router.post("/converse")
async def voice_conversation_turn(
    audio: UploadFile = File(...),
    language: str = Form("en"),
    conversation_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """
    Complete real-time voice conversation turn:
    Microphone audio -> ElevenLabs Scribe STT -> LangChain OpenRouter Agricultural AI
    -> ElevenLabs Multilingual TTS audio response.
    """
    lang = language if language in ("en", "kn") else "en"
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")

    # 1. Speech-to-Text via ElevenLabs Scribe
    transcript = await transcribe_audio_scribe(
        audio_bytes=audio_bytes,
        filename=audio.filename or "recording.webm",
        content_type=audio.content_type or "audio/webm",
        language=lang,
    )
    user_text = transcript["text"]
    if not user_text:
        raise HTTPException(
            status_code=400,
            detail="Could not recognize speech from the recording. Please speak clearly and try again.",
        )

    # 2. AI Agricultural Assistant (OpenRouter + LangChain with live DB tools)
    ai_result = await run_agricultural_chat(
        user=current_user,
        message=user_text,
        language=lang,
        conversation_id=conversation_id,
        is_voice=True,
    )

    # 3. Text-to-Speech via ElevenLabs
    audio_base64 = None
    tts_error = None
    try:
        tts_bytes = await synthesize_speech_elevenlabs(ai_result["reply"], lang)
        audio_base64 = base64.b64encode(tts_bytes).decode("ascii")
    except HTTPException as exc:
        tts_error = exc.detail

    return {
        "conversation_id": ai_result["conversation_id"],
        "user_text": user_text,
        "assistant_text": ai_result["reply"],
        "language": lang,
        "audio_base64": audio_base64,
        "audio_mime_type": "audio/mpeg" if audio_base64 else None,
        "tts_error": tts_error,
    }


async def _save_external_voice_turn(
    user: User,
    conversation_id: Optional[str],
    user_text: str,
    assistant_text: str,
    reply_language: str,
) -> AIConversation:
    now = datetime.now(timezone.utc)
    convo = None
    if conversation_id:
        try:
            convo = await AIConversation.get(PydanticObjectId(conversation_id))
        except Exception:
            convo = None
        if not convo or convo.user_id != str(user.id):
            raise HTTPException(status_code=404, detail="Voice conversation not found.")

    messages = [
        {"role": "user", "content": user_text, "timestamp": now.isoformat()},
        {"role": "assistant", "content": assistant_text, "timestamp": now.isoformat()},
    ]
    if convo is None:
        convo = AIConversation(
            user_id=str(user.id),
            title=user_text[:60] or "Voice Chat",
            messages=messages,
            language=reply_language or "auto",
            is_voice=True,
            created_at=now,
            updated_at=now,
        )
        await convo.insert()
        return convo

    convo.messages.extend(messages)
    convo.language = reply_language or convo.language
    convo.is_voice = True
    convo.updated_at = now
    await convo.save()
    return convo


@router.post("/browser-chat")
async def browser_voice_chat(
    audio: UploadFile = File(...),
    conversation_id: Optional[str] = Form(None),
    language_hint: str = Form("auto"),
    current_user: User = Depends(get_current_user),
):
    """Deepgram STT -> LangChain OpenRouter Agricultural AI -> Deepgram TTS."""
    audio_bytes = await audio.read()
    # An empty/auto hint lets Nova-3 detect the language from each recording.
    selected_language = normalize_language_code(language_hint)
    transcript = await transcribe_audio_deepgram(
        audio_bytes=audio_bytes,
        content_type=audio.content_type or "application/octet-stream",
        language_hint=selected_language,
    )
    user_text = transcript["text"].strip()
    if not user_text:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Deepgram received the {audio.content_type or 'audio'} recording "
                f"({len(audio_bytes)} bytes) but returned no transcript. "
                "Record a clear phrase for a few seconds and try again."
            ),
        )

    stt_language = normalize_language_code(transcript.get("language"))
    script_language = detect_script_language(user_text)
    if selected_language:
        # Respect explicit dropdown selection unless auto-script clearly indicates a different Indic script
        if script_language and not (selected_language in ("mr", "ne") and script_language == "hi"):
            spoken_language = script_language if selected_language == "en" else selected_language
        else:
            spoken_language = selected_language
    elif script_language:
        spoken_language = script_language
    else:
        spoken_language = stt_language or "en"

    target_language = spoken_language or "auto"
    ai_result = await run_agricultural_chat(
        user=current_user,
        message=user_text,
        language=target_language,
        conversation_id=conversation_id,
        is_voice=True,
    )
    reply = ai_result["reply"].strip()
    reply_script = detect_script_language(reply)
    if reply_script:
        if spoken_language in ("mr", "ne", "sa", "kok") and reply_script == "hi":
            tts_language = spoken_language
        else:
            tts_language = reply_script
    else:
        tts_language = "en" if spoken_language == "en" else resolve_tts_language(
            spoken_language,
            reply_script,
            selected_language,
        )

    audio_base64 = None
    tts_error = None
    try:
        tts_bytes = await synthesize_speech_deepgram(reply, tts_language)
        audio_base64 = base64.b64encode(tts_bytes).decode("ascii")
    except HTTPException as exc:
        tts_error = exc.detail
    return {
        "conversation_id": ai_result["conversation_id"],
        "user_text": user_text,
        "assistant_text": reply,
        "language": tts_language,
        "reply_language": tts_language,
        "transcription_language_code": transcript.get("language"),
        "model": ai_result.get("model"),
        "messages": ai_result.get("messages", []),
        "audio_base64": audio_base64,
        "audio_mime_type": "audio/mpeg" if audio_base64 else None,
        "tts_error": tts_error,
    }


@router.post("/external-chat")
async def voice_chat_with_external_service(
    audio: UploadFile = File(...),
    conversation_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """Voice-only pipeline: ElevenLabs STT -> configured chat API -> ElevenLabs TTS."""
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")

    content_type = audio.content_type or "audio/webm"
    transcript = await transcribe_audio_scribe(
        audio_bytes=audio_bytes,
        filename=audio.filename or "recording.webm",
        content_type=content_type,
        language="auto",
    )
    user_text = transcript.get("text", "").strip()
    if not user_text:
        detected_language = transcript.get("language_code") or "not identified"
        raise HTTPException(
            status_code=422,
            detail=(
                f"ElevenLabs Scribe ({settings.ELEVENLABS_STT_MODEL_ID}) received the "
                f"{content_type} recording ({len(audio_bytes)} bytes) but returned no words "
                f"and detected language {detected_language}. Check that the intended microphone "
                "is active, then record a clear sentence for a few seconds and try again."
            ),
        )

    chat_result = await _request_external_chat(user_text, "auto")

    reply = chat_result["reply"].strip()
    if not reply:
        raise HTTPException(status_code=502, detail="External voice-chat service returned an empty reply.")
    reply_language = str(chat_result.get("reply_language") or "auto")
    convo = await _save_external_voice_turn(
        user=current_user,
        conversation_id=conversation_id,
        user_text=user_text,
        assistant_text=reply,
        reply_language=reply_language,
    )

    audio_base64 = None
    tts_error = None
    try:
        tts_bytes = await synthesize_speech_elevenlabs(reply, reply_language)
        audio_base64 = base64.b64encode(tts_bytes).decode("ascii")
    except HTTPException as exc:
        tts_error = exc.detail

    return {
        **chat_result,
        "conversation_id": str(convo.id),
        "user_text": user_text,
        "assistant_text": reply,
        "transcription_language_code": transcript.get("language_code"),
        "audio_base64": audio_base64,
        "audio_mime_type": "audio/mpeg" if audio_base64 else None,
        "tts_error": tts_error,
    }


@router.get("/agent-signed-url")
async def get_agent_signed_url(current_user: User = Depends(get_current_user)):
    """Get a backend-signed WebSocket URL for ElevenLabs Conversational AI Agent."""
    return await get_elevenlabs_agent_signed_url()
