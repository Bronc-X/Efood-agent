from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
from urllib import error, request


ROOT = Path(__file__).resolve().parents[1]


def load_local_environment() -> dict[str, str]:
    env = dict(os.environ)
    path = ROOT / ".env.local"
    if not path.exists():
        raise RuntimeError("Missing .env.local. Copy .env.example and configure it first.")
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        env[name.strip()] = value
    env["AGENT_EXECUTION_MODE"] = "inline"
    env["PYTHONUTF8"] = "1"
    return env


def find_node() -> Path:
    candidates = [
        ROOT.parent / "local-node" / "node.exe",
        Path(shutil.which("node") or ""),
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise RuntimeError("Node.js was not found. Install the frontend dependencies first.")


def frontend_command(node: Path) -> tuple[list[str], Path]:
    local_vite = ROOT / "frontend" / "node_modules" / "vite" / "bin" / "vite.js"
    if local_vite.is_file():
        return (
            [
                str(node),
                str(local_vite),
                "--config",
                str(ROOT / "frontend" / "vite.config.ts"),
                "--host",
                "0.0.0.0",
                "--port",
                "5173",
            ],
            ROOT / "frontend",
        )
    runtime = ROOT.parent / "frontend-runtime"
    runtime_vite = runtime / "node_modules" / "vite" / "bin" / "vite.js"
    runtime_config = runtime / "vite.local.mjs"
    if runtime_vite.is_file() and runtime_config.is_file():
        return (
            [str(node), str(runtime_vite), "--config", str(runtime_config)],
            runtime,
        )
    raise RuntimeError("Frontend dependencies were not found. Run npm install first.")


def wait_for_backend(process: subprocess.Popen, attempts: int = 60) -> None:
    for _ in range(attempts):
        if process.poll() is not None:
            raise RuntimeError("The backend exited before becoming ready.")
        try:
            with request.urlopen("http://127.0.0.1:8000/api/health", timeout=1):
                return
        except (error.URLError, TimeoutError):
            time.sleep(0.5)
    raise RuntimeError("The backend did not become ready on port 8000.")


def main() -> None:
    backend_env = load_local_environment()
    frontend_env = dict(os.environ)
    frontend_env["PYTHONUTF8"] = "1"
    node = find_node()
    frontend_args, frontend_cwd = frontend_command(node)
    if "--check" in sys.argv[1:]:
        print("Local server configuration is valid.")
        print("Backend, frontend and scheduler runtimes were found.")
        return
    creation_flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    processes: list[subprocess.Popen] = []

    def start_scheduler() -> subprocess.Popen:
        process = subprocess.Popen(
            [sys.executable, "-m", "app.local_scheduler"],
            cwd=ROOT / "backend",
            env=backend_env,
            creationflags=creation_flags,
        )
        processes.append(process)
        return process

    try:
        backend = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
            ],
            cwd=ROOT / "backend",
            env=backend_env,
            creationflags=creation_flags,
        )
        processes.append(backend)
        wait_for_backend(backend)
        scheduler = start_scheduler()
        frontend = subprocess.Popen(
            frontend_args,
            cwd=frontend_cwd,
            env=frontend_env,
            creationflags=creation_flags,
        )
        processes.append(frontend)
        print("Local agent server is ready: http://localhost:5173/", flush=True)
        print("Collection runs at 09:00; due diligence runs at 09:10.", flush=True)
        print("Press Ctrl+C to stop all local services.", flush=True)
        while backend.poll() is None and frontend.poll() is None:
            if scheduler.poll() is not None:
                print("The local scheduler stopped; restarting it.", flush=True)
                scheduler = start_scheduler()
            time.sleep(1)
        exited = [(process.pid, process.returncode) for process in processes if process.poll() is not None]
        raise RuntimeError(f"A local service exited unexpectedly: {exited}")
    except KeyboardInterrupt:
        pass
    finally:
        for process in reversed(processes):
            if process.poll() is None:
                process.terminate()
        for process in processes:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    main()
