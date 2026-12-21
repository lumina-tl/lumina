"""Google Gemini translation."""
from __future__ import annotations

from .._base import (
    TranslateError,
    build_batch_prompt,
    build_single_prompt,
    build_system_instruction,
    http_post_json,
    parse_batch_response,
)
from utils.logger import log

_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
_DEFAULT_MODEL = "gemini-3.5-flash-lite"


def _resolve(config: dict) -> tuple[str, str]:
    api_key = config.get("geminiApiKey") or ""
    model = config.get("geminiModel") or _DEFAULT_MODEL
    if not api_key:
        raise TranslateError("Gemini API key not configured")
    return api_key, model


def _generate_content(
    api_key: str,
    model: str,
    system: str,
    user: str,
    *,
    json_mode: bool,
) -> str:
    url = f"{_API_BASE}/models/{model}:generateContent?key={api_key}"
    generation_config: dict[str, object] = {"temperature": 0.3}
    if json_mode:
        generation_config["responseMimeType"] = "application/json"
    body = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": generation_config,
    }
    try:
        result = http_post_json(url, body)
    except Exception as e:
        raise TranslateError(f"Gemini request failed: {e}") from e

    candidates = result.get("candidates") or []
    if not candidates:
        raise TranslateError(f"Gemini returned no candidates: {result}")
    parts = (candidates[0].get("content") or {}).get("parts") or []
    return "".join(p.get("text", "") for p in parts).strip()


def translate_batch(
    texts: list[str], target: str, config: dict
) -> list[str]:
    api_key, model = _resolve(config)

    log.debug(f"Gemini translate: model={model} count={len(texts)}")
    system = build_system_instruction(config, target, previous_line="")
    log.debug(f"Gemini system prompt: {system[:200]}{'...' if len(system) > 200 else ''}")
    user = build_batch_prompt(
        texts,
        target,
        previous_lines=config.get("previousLines"),
        types=config.get("types"),
        page_context=config.get("pageContext"),
    )

    raw = _generate_content(api_key, model, system, user, json_mode=True)
    return parse_batch_response(raw, len(texts), label="Gemini")


def translate(text: str, target: str, config: dict) -> str:
    api_key, model = _resolve(config)

    log.debug(f"Gemini translate: model={model}")
    system = build_system_instruction(config, target)
    log.debug(f"Gemini system prompt: {system[:200]}{'...' if len(system) > 200 else ''}")
    prev = config.get("previousLines") or ""
    if isinstance(prev, list):
        prev = " / ".join(str(p) for p in prev if p)
    user = build_single_prompt(
        text,
        target,
        previous_line=prev,
        page_context=config.get("pageContext"),
    )

    return _generate_content(api_key, model, system, user, json_mode=False)
