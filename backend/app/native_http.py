from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

import httpx


SUPPORTED_BACKENDS = {"auto", "httpx", "curl"}
REDIRECT_STATUSES = {301, 302, 303, 307, 308}


@dataclass(frozen=True, slots=True)
class NativeResponse:
    status_code: int
    headers: httpx.Headers
    content: bytes
    url: str

    @property
    def text(self) -> str:
        content_type = self.headers.get("content-type", "").lower()
        if "charset=gb" in content_type or b"charset=gb" in self.content[:2048].lower():
            return self.content.decode("gb18030", errors="replace")
        return self.content.decode("utf-8", errors="replace")

    def json(self):
        return json.loads(self.text)


def public_http_backend() -> str:
    value = os.getenv("PUBLIC_HTTP_BACKEND", "auto").strip().lower()
    if value not in SUPPORTED_BACKENDS:
        raise ValueError("PUBLIC_HTTP_BACKEND 必须是 auto、httpx 或 curl")
    return value


def native_fetcher_status() -> dict[str, str | bool | None]:
    path = _curl_path(required=False)
    return {
        "backend": public_http_backend(),
        "curl_available": path is not None,
        "curl_path": str(path) if path else None,
    }


async def request_public_url(
    url: str,
    *,
    method: str = "GET",
    params: dict[str, str] | None = None,
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: float = 20.0,
    transport: httpx.AsyncBaseTransport | None = None,
    follow_redirects: bool = False,
    allowed_hosts: set[str],
    max_bytes: int = 200 * 1024 * 1024,
) -> httpx.Response | NativeResponse:
    request_url = _url_with_params(url, params)
    backend = public_http_backend()
    if backend != "curl" or transport is not None:
        try:
            async with httpx.AsyncClient(
                transport=transport,
                timeout=timeout,
                follow_redirects=follow_redirects,
                headers=headers,
            ) as client:
                return await client.request(method, request_url, content=body)
        except httpx.TransportError:
            if backend != "auto" or transport is not None:
                raise
    return await asyncio.to_thread(
        curl_request,
        request_url,
        method=method,
        headers=headers,
        body=body,
        timeout=timeout,
        follow_redirects=follow_redirects,
        allowed_hosts=allowed_hosts,
        max_bytes=max_bytes,
    )


def curl_request(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: float = 20.0,
    follow_redirects: bool = False,
    allowed_hosts: set[str],
    max_bytes: int = 200 * 1024 * 1024,
) -> NativeResponse:
    curl = _curl_path(required=True)
    normalized_hosts = {host.lower().rstrip(".") for host in allowed_hosts}
    current_url = _validate_url(url, normalized_hosts)
    current_method = method.upper()
    current_body = body
    for redirect_count in range(6):
        response = _curl_once(
            curl,
            current_url,
            method=current_method,
            headers=headers or {},
            body=current_body,
            timeout=timeout,
            max_bytes=max_bytes,
        )
        if not follow_redirects or response.status_code not in REDIRECT_STATUSES:
            return response
        location = response.headers.get("location")
        if not location or redirect_count == 5:
            raise httpx.ConnectError(
                "公开信息站点重定向无效",
                request=httpx.Request(current_method, current_url),
            )
        current_url = _validate_url(urljoin(current_url, location), normalized_hosts)
        if response.status_code == 303 or (
            response.status_code in {301, 302} and current_method == "POST"
        ):
            current_method = "GET"
            current_body = None
    raise httpx.ConnectError(
        "公开信息站点重定向次数过多",
        request=httpx.Request(current_method, current_url),
    )


def _curl_once(
    curl: Path,
    url: str,
    *,
    method: str,
    headers: dict[str, str],
    body: bytes | None,
    timeout: float,
    max_bytes: int,
) -> NativeResponse:
    with tempfile.TemporaryDirectory(prefix="zhonghui-public-fetch-") as directory:
        root = Path(directory)
        response_path = root / "response.bin"
        header_path = root / "response.headers"
        request_header_path = root / "request.headers"
        body_path = root / "request.bin"
        request_header_path.write_text(
            "".join(f"{name}: {value}\n" for name, value in headers.items()),
            encoding="utf-8",
        )
        arguments = [
            str(curl),
            "--silent",
            "--show-error",
            "--request",
            method,
            "--connect-timeout",
            str(max(1, min(round(timeout), 60))),
            "--max-time",
            str(max(1, round(timeout))),
            "--max-filesize",
            str(max_bytes),
            "--proto",
            "=http,https",
            "--header",
            f"@{request_header_path}",
            "--output",
            str(response_path),
            "--dump-header",
            str(header_path),
            "--write-out",
            "%{http_code}\n%{url_effective}",
        ]
        if body is not None:
            body_path.write_bytes(body)
            arguments.extend(["--data-binary", f"@{body_path}"])
        arguments.append(url)
        try:
            completed = subprocess.run(
                arguments,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout + 5,
                check=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except subprocess.TimeoutExpired as exc:
            raise httpx.ReadTimeout(
                "本机抓取工具请求超时", request=httpx.Request(method, url)
            ) from exc
        if completed.returncode != 0:
            error = completed.stderr.strip() or "本机抓取工具连接失败"
            if completed.returncode == 28:
                raise httpx.ReadTimeout(error, request=httpx.Request(method, url))
            raise httpx.ConnectError(error, request=httpx.Request(method, url))
        output_lines = completed.stdout.strip().splitlines()
        try:
            status_code = int(output_lines[-2])
            effective_url = output_lines[-1].strip()
        except (IndexError, ValueError) as exc:
            raise httpx.ConnectError(
                "本机抓取工具响应状态无效",
                request=httpx.Request(method, url),
            ) from exc
        content = response_path.read_bytes() if response_path.exists() else b""
        if len(content) > max_bytes:
            raise httpx.ConnectError(
                "公开信息响应超过允许大小",
                request=httpx.Request(method, url),
            )
        return NativeResponse(
            status_code=status_code,
            headers=httpx.Headers(_read_headers(header_path)),
            content=content,
            url=effective_url or url,
        )


def _read_headers(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="iso-8859-1", errors="replace").splitlines():
        if ":" not in line:
            continue
        name, value = line.split(":", 1)
        values[name.strip().lower()] = value.strip()
    return values


def _validate_url(url: str, allowed_hosts: set[str]) -> str:
    parsed = urlparse(url.strip())
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme not in {"http", "https"} or hostname not in allowed_hosts:
        raise ValueError("本机抓取工具拒绝访问未登记域名")
    return urlunparse((parsed.scheme, hostname, parsed.path or "/", "", parsed.query, ""))


def _url_with_params(url: str, params: dict[str, str] | None) -> str:
    if not params:
        return url
    parsed = urlparse(url)
    query = [*parse_qsl(parsed.query, keep_blank_values=True), *params.items()]
    return urlunparse(parsed._replace(query=urlencode(query)))


def _curl_path(*, required: bool) -> Path | None:
    configured = os.getenv("PUBLIC_CURL_PATH", "").strip()
    candidates = [
        Path(configured) if configured else None,
        Path(shutil.which("curl.exe") or ""),
        Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "curl.exe",
    ]
    for candidate in candidates:
        if candidate and candidate.is_file():
            return candidate
    if required:
        raise RuntimeError("未找到 Windows curl 抓取工具")
    return None
