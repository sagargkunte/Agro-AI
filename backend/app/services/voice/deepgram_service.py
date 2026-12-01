"""Deepgram speech-to-text and text-to-speech helpers for voice chat."""

from typing import Optional

import httpx
from fastapi import HTTPException

from app.core.config import settings

DEEPGRAM_API_BASE = "https://api.deepgram.com"

# Nova-3 multilingual accepts these as language_hint while language=multi.
MULTILINGUAL_STT_LANGUAGES = {"bn", "en", "gu", "hi", "kn", "mr", "ta", "te"}

# These Nova-3 languages are monolingual only. A language_hint for them is rejected.
MONOLINGUAL_STT_LANGUAGES = {"as", "brx", "ks", "kok", "ml", "ne", "or", "pa", "sat", "sd", "ur"}

LANGUAGE_NAMES = {
    "english": "en",
    "assamese": "as",
    "bengali": "bn",
    "bangla": "bn",
    "bodo": "brx",
    "gujarati": "gu",
    "hindi": "hi",
    "kannada": "kn",
    "kashmiri": "ks",
    "konkani": "kok",
    "malayalam": "ml",
    "marathi": "mr",
    "nepali": "ne",
    "odia": "or",
    "oriya": "or",
    "punjabi": "pa",
    "santali": "sat",
    "sindhi": "sd",
    "tamil": "ta",
    "telugu": "te",
    "urdu": "ur",
}

TTS_VOICE_BY_LANGUAGE = {
    "bn": "flux-afsana-bn",
    "bg": "flux-desislava-bg",
    "ca": "flux-jordi-ca",
    "zh": "flux-bo-zh",
    "hr": "flux-dalibor-hr",
    "cs": "flux-jakub-cs",
    "da": "flux-pernille-da",
    "nl": "flux-anouk-nl",
    "et": "flux-triin-et",
    "fi": "flux-kirsi-fi",
    "fr": "flux-arnaud-fr",
    "de": "flux-benjamin-de",
    "el": "flux-kostas-el",
    "gu": "flux-bhavna-gu",
    "hi": "flux-anjali-hi",
    "hu": "flux-bence-hu",
    "id": "flux-dewi-id",
    "it": "flux-angela-it",
    "ja": "flux-ayumi-ja",
    "kn": "flux-manjunath-kn",
    "ko": "flux-eunji-ko",
    "lv": "flux-agnese-lv",
    "lt": "flux-goda-lt",
    "ms": "flux-haziq-ms",
    "mr": "flux-pooja-mr",
    "no": "flux-erlend-no",
    "pl": "flux-bartosz-pl",
    "pt": "flux-bianca-pt",
    "ro": "flux-cosmin-ro",
    "ru": "flux-andrei-ru",
    "sk": "flux-dominika-sk",
    "sl": "flux-gregor-sl",
    "es": "flux-aina-es",
    "sv": "flux-axel-sv",
    "tl": "flux-jerome-tl",
    "ta": "flux-kavya-ta",
    "te": "flux-sravani-te",
    "tr": "flux-gizem-tr",
    "uk": "flux-denys-uk",
    "ur": "flux-ambreen-ur",
    "vi": "flux-hoa-vi",
}


def normalize_language_code(language: Optional[str]) -> Optional[str]:
    """Map a language name or tag to a base code. 'auto' stays unset."""
    if language is None:
        return None
    code = str(language).strip().lower().replace("_", "-")
    if not code or code == "auto":
        return None
    if code in LANGUAGE_NAMES:
        return LANGUAGE_NAMES[code]
    base = code.split("-")[0]
    return LANGUAGE_NAMES.get(base, base)


def listen_query(language_hint: Optional[str]) -> dict:
    """Build Nova-3 listen parameters for an Indian language selection."""
    params = {
        "model": settings.DEEPGRAM_STT_MODEL,
        "smart_format": "true",
    }
    code = normalize_language_code(language_hint)
    if code in MONOLINGUAL_STT_LANGUAGES:
        params["language"] = code
        return params
    params["language"] = "multi"
    if code in MULTILINGUAL_STT_LANGUAGES:
        params["language_hint"] = code
    return params


def detect_script_language(text: Optional[str]) -> Optional[str]:
    """Infer an Indic/script language code from Unicode characters when STT omits it."""
    if not text:
        return None
    for ch in text:
        code_point = ord(ch)
        if 0x0C80 <= code_point <= 0x0CFF:
            return "kn"
        if 0x0900 <= code_point <= 0x097F:
            return "hi"
        if 0x0B80 <= code_point <= 0x0BFF:
            return "ta"
        if 0x0C00 <= code_point <= 0x0C7F:
            return "te"
        if 0x0980 <= code_point <= 0x09FF:
            return "bn"
        if 0x0A80 <= code_point <= 0x0AFF:
            return "gu"
        if 0x0D00 <= code_point <= 0x0D7F:
            return "ml"
        if 0x0A00 <= code_point <= 0x0A7F:
            return "pa"
        if 0x0B00 <= code_point <= 0x0B7F:
            return "or"
        if 0x0600 <= code_point <= 0x06FF:
            return "ur"
    return None


def resolve_tts_language(
    reply_language: Optional[str],
    detected_language: Optional[str],
    selected_language: Optional[str],
) -> str:
    """Choose the language used to speak the chat reply."""
    for candidate in (reply_language, detected_language, selected_language):
        code = normalize_language_code(candidate)
        if code:
            return code
    return "en"


def _audio_content_type(content_type: Optional[str]) -> str:
    media_type = (content_type or "application/octet-stream").split(";")[0].strip().lower()
    return media_type or "application/octet-stream"


def _require_deepgram_key() -> str:
    if not settings.DEEPGRAM_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Deepgram is not configured. Set DEEPGRAM_API_KEY in the backend environment.",
        )
    return settings.DEEPGRAM_API_KEY


async def transcribe_audio_deepgram(
    audio_bytes: bytes,
    content_type: str,
    language_hint: Optional[str] = None,
) -> dict:
    """Transcribe a recording with Nova-3, using the selected Indian language."""
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    api_key = _require_deepgram_key()
    params = listen_query(language_hint)
    selected_language = params.get("language_hint") or (
        params.get("language") if params.get("language") != "multi" else None
    )

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{DEEPGRAM_API_BASE}/v1/listen",
                params=params,
                content=audio_bytes,
                headers={
                    "Authorization": f"Token {api_key}",
                    "Content-Type": _audio_content_type(content_type),
                    "Accept": "application/json",
                },
            )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Deepgram transcription timed out.")
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"Could not connect to Deepgram: {exc}")

    if response.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Deepgram transcription failed (HTTP {response.status_code}): {response.text[:350]}",
        )
    try:
        result = response.json()
        channel = result["results"]["channels"][0]
        alternative = channel["alternatives"][0]
    except (ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(status_code=502, detail="Deepgram returned an invalid transcription response.")

    transcript = str(alternative.get("transcript") or "").strip()
    languages = alternative.get("languages") or []
    detected_language = (
        languages[0]
        if languages
        else channel.get("detected_language") or result.get("metadata", {}).get("detected_language")
    )
    if not isinstance(detected_language, str):
        detected_language = None
    detected_language = normalize_language_code(detected_language) or selected_language
    return {"text": transcript, "language": detected_language, "raw": result}


async def synthesize_speech_deepgram(text: str, language: Optional[str] = None) -> bytes:
    """Create MP3 speech with a Deepgram Flux voice for the reply language."""
    if not text.strip():
        raise HTTPException(status_code=400, detail="Text for speech is empty.")
    api_key = _require_deepgram_key()
    language_code = normalize_language_code(language) or "en"
    if language_code == "kn" and settings.DEEPGRAM_TTS_KN_VOICE:
        voice = settings.DEEPGRAM_TTS_KN_VOICE
    elif language_code == "en" and settings.DEEPGRAM_TTS_EN_VOICE:
        voice = settings.DEEPGRAM_TTS_EN_VOICE
    else:
        voice = TTS_VOICE_BY_LANGUAGE.get(language_code)
    if not voice:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Deepgram can transcribe '{language_code}', but it has no voice for speaking that language. "
                "The reply is available as text."
            ),
        )

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{DEEPGRAM_API_BASE}/v2/speak",
                params={"model": voice},
                json={"text": text},
                headers={
                    "Authorization": f"Token {api_key}",
                    "Content-Type": "application/json",
                    "Accept": "audio/mpeg",
                },
            )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Deepgram speech generation timed out.")
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"Could not connect to Deepgram speech: {exc}")

    if response.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Deepgram speech generation failed (HTTP {response.status_code}): {response.text[:350]}",
        )
    return response.content
