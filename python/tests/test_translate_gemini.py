"""Tests for Google Gemini single-text and batch translation."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

from services.translate import TranslateError, translate_text, translate_texts
from services.translate.provider import gemini


def _gemini_response(text: str) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": text}]}}]}


def test_gemini_single_translate_uses_plain_text_mode():
    prompt_file = (
        Path(__file__).resolve().parents[1]
        / "prompts"
        / "generative-fill-prompt-generator.md"
    )
    idea = "add a glowing red lantern"
    instruction = prompt_file.read_text(encoding="utf-8").replace("{{prompt}}", idea)
    expected = "Add a warm glowing red paper lantern while keeping the scene intact."
    calls: list[tuple[str, dict]] = []

    def fake_post(url: str, body: dict) -> dict:
        calls.append((url, body))
        return _gemini_response(expected)

    with patch.object(gemini, "http_post_json", side_effect=fake_post):
        result = translate_text(
            idea,
            {
                "provider": "gemini",
                "geminiApiKey": "test-key",
                "geminiModel": "gemini-3.5-flash-lite",
                "llmInstruction": instruction,
                "targetLang": "English",
            },
        )

    assert result == expected
    assert len(calls) == 1
    url, body = calls[0]
    assert url.endswith("/models/gemini-3.5-flash-lite:generateContent?key=test-key")
    assert "responseMimeType" not in body["generationConfig"]
    assert body["system_instruction"]["parts"][0]["text"] == instruction
    user_prompt = body["contents"][0]["parts"][0]["text"]
    assert "JSON array of text segments" not in user_prompt
    assert idea in user_prompt


def test_gemini_single_translate_passes_previous_lines_and_page_context():
    calls: list[dict] = []

    def fake_post(_url: str, body: dict) -> dict:
        calls.append(body)
        return _gemini_response("And then?")

    with patch.object(gemini, "http_post_json", side_effect=fake_post):
        result = gemini.translate(
            "それで？",
            "English",
            {
                "geminiApiKey": "test-key",
                "llmInstruction": "Prev={{previous_line}} Target={{target_language}}",
                "previousLines": ["Wait here.", "Okay."],
                "pageContext": '[Line 1]\nSource: "Wait here."',
            },
        )

    assert result == "And then?"
    body = calls[0]
    assert body["system_instruction"]["parts"][0]["text"] == (
        "Prev=Wait here. / Okay. Target=English"
    )
    user_prompt = body["contents"][0]["parts"][0]["text"]
    assert '[Line 1]\nSource: "Wait here."' in user_prompt
    assert "それで？" in user_prompt


def test_gemini_batch_translate_keeps_json_mode():
    calls: list[dict] = []

    def fake_post(_url: str, body: dict) -> dict:
        calls.append(body)
        return _gemini_response('{"0": "Hello", "1": "Goodbye"}')

    with patch.object(gemini, "http_post_json", side_effect=fake_post):
        result = translate_texts(
            ["こんにちは", "さようなら"],
            {"provider": "gemini", "geminiApiKey": "test-key", "targetLang": "English"},
        )

    assert result == ["Hello", "Goodbye"]
    body = calls[0]
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    user_prompt = body["contents"][0]["parts"][0]["text"]
    assert "JSON array of text segments" in user_prompt


def test_gemini_single_translate_requires_api_key():
    try:
        gemini.translate("hello", "English", {"geminiApiKey": ""})
    except TranslateError as exc:
        assert "API key" in str(exc)
    else:
        raise AssertionError("Expected TranslateError when geminiApiKey is missing")


def test_gemini_single_translate_raises_on_empty_candidates():
    with patch.object(gemini, "http_post_json", return_value={"candidates": []}):
        try:
            gemini.translate("hello", "English", {"geminiApiKey": "test-key"})
        except TranslateError as exc:
            assert "no candidates" in str(exc)
        else:
            raise AssertionError("Expected TranslateError when candidates is empty")
