import io
import urllib.error

import pytest
from PIL import Image

from services.generative_fill.cloud.cloudflare import CloudflareFlux2Klein4B


def test_cloudflare_generate_posts_reference_and_saves_patch(tmp_path, monkeypatch):
    source_path = tmp_path / "source.png"
    Image.new("RGB", (640, 480), "white").save(source_path)
    response_image = io.BytesIO()
    Image.new("RGB", (256, 256), "red").save(response_image, format="PNG")

    class Response:
        status = 200
        headers = {"content-type": "image/png"}

        @staticmethod
        def read():
            return response_image.getvalue()

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

    calls = []
    monkeypatch.setattr(
        "services.generative_fill.cloud.cloudflare.urllib.request.urlopen",
        lambda *args, **kwargs: (calls.append((args, kwargs)) or Response()),
    )
    monkeypatch.setenv("LUMINA_CACHE_DIR", str(tmp_path / "cache"))
    model = CloudflareFlux2Klein4B()

    result = model.generate(
        str(source_path),
        [{"x": 20, "y": 30, "w": 120, "h": 80}],
        "A red flower",
        {"accountId": "a" * 32, "apiToken": "user-token"},
    )

    assert result[0]["bbox"] == {"x": 20, "y": 30, "w": 120, "h": 80}
    with Image.open(result[0]["imagePath"]) as patch:
        assert patch.size == (120, 80)
    request = calls[0][0][0]
    assert request.full_url.endswith("/accounts/" + "a" * 32 + "/ai/run/@cf/black-forest-labs/flux-2-klein-4b")
    assert request.headers["Authorization"] == "Bearer user-token"
    assert request.headers["Content-type"].startswith("multipart/form-data; boundary=")
    body = request.data
    from services.generative_fill.prompt import build_prompt

    expected_prompt = build_prompt("A red flower")
    assert expected_prompt.encode() in body
    assert b"A red flower" in body
    assert b"<|im_start|>" not in body
    assert b' name="width"' in body and b"176" in body
    assert b' name="height"' in body and b"144" in body
    assert b' name="input_image_0"; filename="image.png"' in body


def test_cloudflare_logs_http_error_details_without_request_secrets(monkeypatch, capsys):
    error_body = b'{"success":false,"errors":[{"code":1001,"message":"Invalid image dimensions"}]}'

    def fail_request(*_args, **_kwargs):
        raise urllib.error.HTTPError(
            "https://example.invalid", 400, "Bad Request", {}, io.BytesIO(error_body)
        )

    monkeypatch.setattr(
        "services.generative_fill.cloud.cloudflare.urllib.request.urlopen", fail_request
    )

    with pytest.raises(RuntimeError, match="HTTP 400.*Invalid image dimensions"):
        CloudflareFlux2Klein4B._request(Image.new("RGB", (64, 64)), "private prompt", "a" * 32, "secret-token")

    output = capsys.readouterr().out
    assert "Invalid image dimensions" in output
    assert "secret-token" not in output
    assert "private prompt" not in output


def test_cloudflare_requires_account_and_token_before_request(tmp_path):
    source_path = tmp_path / "source.png"
    Image.new("RGB", (64, 64), "white").save(source_path)
    with pytest.raises(ValueError, match="Configure your Cloudflare"):
        CloudflareFlux2Klein4B().generate(
            str(source_path),
            [{"x": 0, "y": 0, "w": 32, "h": 32}],
            "fill",
            {},
        )


def test_cloudflare_rejects_regions_outside_image(tmp_path):
    source_path = tmp_path / "source.png"
    Image.new("RGB", (64, 64), "white").save(source_path)
    with pytest.raises(ValueError, match="fit inside"):
        CloudflareFlux2Klein4B().generate(
            str(source_path),
            [{"x": 50, "y": 50, "w": 20, "h": 20}],
            "fill",
            {"accountId": "a" * 32, "apiToken": "token"},
        )
