from pathlib import Path


def build_prompt(prompt: str) -> str:
    prompt_file = Path(__file__).resolve().parents[2] / "prompts" / "generative-fill-default.md"
    template = prompt_file.read_text(encoding="utf-8")
    return template.replace("{{prompt}}", prompt.strip())
