"""Unit tests for unified multilingual voice + AI chatbot integration."""

from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from starlette.datastructures import UploadFile

from app.api.routes.voice import browser_voice_chat
from app.services.ai.agent_service import (
    _build_user_tools,
    _extract_text_tool_calls,
    _resolve_language_instruction,
)
from app.services.voice.deepgram_service import detect_script_language


def test_detect_script_language():
    assert detect_script_language("ನಮಸ್ಕಾರ, ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?") == "kn"
    assert detect_script_language("नमस्ते, आज टमाटर का भाव क्या है?") == "hi"
    assert detect_script_language("வணக்கம், தக்காளி விலை என்ன?") == "ta"
    assert detect_script_language("నమస్కారం, టమాటా ధర ఎంత?") == "te"
    assert detect_script_language("What is the price of tomatoes?") is None


def test_resolve_language_instruction():
    code, instruction = _resolve_language_instruction("hi")
    assert code == "hi"
    assert "Hindi" in instruction and "(hi)" in instruction

    code_kn, instruction_kn = _resolve_language_instruction("kn-IN")
    assert code_kn == "kn"
    assert "Kannada" in instruction_kn

    code_auto, instruction_auto = _resolve_language_instruction("auto")
    assert code_auto == "auto"
    assert "exact same language" in instruction_auto


@pytest.mark.asyncio
async def test_browser_voice_chat_uses_unified_agent_and_matches_spoken_language():
    fake_user = SimpleNamespace(id="user123", role="farmer")
    fake_audio = UploadFile(filename="voice.webm", file=BytesIO(b"fake-audio-bytes"))

    with (
        patch(
            "app.api.routes.voice.transcribe_audio_deepgram",
            new=AsyncMock(return_value={"text": "नमस्ते, आज गेहूं का भाव क्या है?", "language": "hi"}),
        ) as mock_stt,
        patch(
            "app.api.routes.voice.run_agricultural_chat",
            new=AsyncMock(
                return_value={
                    "conversation_id": "conv-1",
                    "reply": "आज गेहूं का भाव 2400 रुपये प्रति क्विंटल है।",
                    "language": "hi",
                    "model": "test-model",
                    "messages": [
                        {"role": "user", "content": "नमस्ते, आज गेहूं का भाव क्या है?"},
                        {"role": "assistant", "content": "आज गेहूं का भाव 2400 रुपये प्रति क्विंटल है।"},
                    ],
                }
            ),
        ) as mock_agent,
        patch(
            "app.api.routes.voice.synthesize_speech_deepgram",
            new=AsyncMock(return_value=b"mp3-bytes"),
        ) as mock_tts,
    ):
        result = await browser_voice_chat(
            audio=fake_audio,
            conversation_id=None,
            language_hint="auto",
            current_user=fake_user,
        )

    mock_stt.assert_awaited_once()
    mock_agent.assert_awaited_once_with(
        user=fake_user,
        message="नमस्ते, आज गेहूं का भाव क्या है?",
        language="hi",
        conversation_id=None,
        is_voice=True,
    )
    mock_tts.assert_awaited_once_with("आज गेहूं का भाव 2400 रुपये प्रति क्विंटल है।", "hi")
    assert result["conversation_id"] == "conv-1"
    assert result["language"] == "hi"
    assert result["reply_language"] == "hi"
    assert result["audio_base64"] is not None
    assert len(result["messages"]) == 2


def test_agent_exposes_all_platform_tools():
    fake_user = SimpleNamespace(id="farmer123", role="farmer")
    tools = _build_user_tools(fake_user)
    tool_names = {t.name for t in tools}
    assert tool_names == {
        "search_active_crop_listings",
        "get_my_listings",
        "get_my_bids_and_best_offers",
        "get_real_market_prices",
        "get_crop_market_forecast_and_rates",
        "recommend_best_markets",
        "get_my_transactions",
        "get_my_reward_points",
        "search_equipment_and_deals",
        "get_my_wallet_balance",
    }


def test_extract_text_tool_calls_parses_llama_json_output():
    fake_user = SimpleNamespace(id="farmer123", role="farmer")
    tool_map = {t.name: t for t in _build_user_tools(fake_user)}

    raw = '{"name": "get_real_market_prices", "parameters": {"crop_name": "tomato"}}'
    parsed = _extract_text_tool_calls(raw, tool_map)
    assert parsed == [{"name": "get_real_market_prices", "args": {"crop_name": "tomato"}}]

    fenced = 'Sure, checking now:\n```json\n{"name": "get_my_bids_and_best_offers", "arguments": {"crop_name": "wheat"}}\n```'
    parsed_fenced = _extract_text_tool_calls(fenced, tool_map)
    assert parsed_fenced == [{"name": "get_my_bids_and_best_offers", "args": {"crop_name": "wheat"}}]

    truncated = 'नमस्कार, नन्हे sir मनीष आर.\n{"name": "get_my_bids_and_best_offers", "parameters": {"crop_name": "Wheat'
    parsed_truncated = _extract_text_tool_calls(truncated, tool_map)
    assert parsed_truncated == [{"name": "get_my_bids_and_best_offers", "args": {"crop_name": "Wheat"}}]
