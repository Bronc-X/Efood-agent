from __future__ import annotations

import subprocess
from importlib import import_module
from pathlib import Path

import pytest


def module():
    return import_module("app.native_http")


def test_native_curl_fetcher_returns_content_and_headers(monkeypatch):
    item = module()
    monkeypatch.setattr(item, "_curl_path", lambda **_: Path("curl.exe"))

    def fake_run(arguments, **_kwargs):
        output_path = Path(arguments[arguments.index("--output") + 1])
        header_path = Path(arguments[arguments.index("--dump-header") + 1])
        output_path.write_bytes("公开招标公告".encode("utf-8"))
        header_path.write_text(
            "HTTP/1.1 200 OK\nContent-Type: text/html; charset=utf-8\n",
            encoding="iso-8859-1",
        )
        return subprocess.CompletedProcess(
            arguments,
            0,
            "200\nhttps://ggzy.example.cn/list.html",
            "",
        )

    monkeypatch.setattr(item.subprocess, "run", fake_run)

    response = item.curl_request(
        "https://ggzy.example.cn/list.html",
        allowed_hosts={"ggzy.example.cn"},
    )

    assert response.status_code == 200
    assert response.text == "公开招标公告"
    assert response.headers.get("Content-Type") == "text/html; charset=utf-8"


def test_native_curl_fetcher_rejects_unregistered_host_before_launch(monkeypatch):
    item = module()
    launched = False

    def fake_run(*_args, **_kwargs):
        nonlocal launched
        launched = True

    monkeypatch.setattr(item.subprocess, "run", fake_run)

    with pytest.raises(ValueError, match="未登记域名"):
        item.curl_request(
            "https://private.example/file",
            allowed_hosts={"ggzy.example.cn"},
        )

    assert launched is False


def test_native_fetcher_status_never_exposes_secrets(monkeypatch):
    item = module()
    monkeypatch.setenv("PUBLIC_HTTP_BACKEND", "auto")
    monkeypatch.setattr(item, "_curl_path", lambda **_: Path("curl.exe"))

    status = item.native_fetcher_status()

    assert status == {
        "backend": "auto",
        "curl_available": True,
        "curl_path": "curl.exe",
    }
