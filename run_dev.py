"""Run PyMailHog backend + frontend from one file (local development).

On Render/production (PORT or RENDER set) it only starts the backend on $PORT.
"""
from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"

IS_PRODUCTION = bool(os.environ.get("RENDER") or os.environ.get("PORT"))


def _backend_python() -> str:
    """Return a usable python interpreter for the backend."""
    if sys.platform == "win32":
        candidates = [
            BACKEND / ".venv" / "Scripts" / "python.exe",
            BACKEND / ".venv" / "Scripts" / "python",
        ]
    else:
        candidates = [BACKEND / ".venv" / "bin" / "python"]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return "python3" if sys.platform != "win32" else "python"


def stream(prefix: str, proc: subprocess.Popen[str]) -> None:
    assert proc.stdout is not None
    for line in proc.stdout:
        print(f"[{prefix}] {line.rstrip()}")


def main() -> None:
    python = _backend_python()
    env = os.environ.copy()
    env["PYTHONPATH"] = str(BACKEND)

    port = os.environ.get("PORT", "8000")
    backend_args = [
        python, "-m", "uvicorn", "app.main:app",
        "--host", "0.0.0.0", "--port", port,
    ]
    if not IS_PRODUCTION:
        backend_args.append("--reload")

    backend = subprocess.Popen(
        backend_args,
        cwd=BACKEND,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )

    procs = [backend]
    if not IS_PRODUCTION:
        if not (FRONTEND / "node_modules").exists():
            print("Frontend node_modules not found. Run `npm install` in frontend first.")
            backend.terminate()
            sys.exit(1)
        # shell=True so `npm` (a .cmd on Windows) resolves correctly.
        frontend = subprocess.Popen(
            ["npm", "run", "dev"],
            cwd=FRONTEND,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            shell=True,
        )
        procs.append(frontend)

    for proc in procs:
        thread = threading.Thread(target=stream, args=("frontend" if proc is not backend else "backend", proc), daemon=True)
        thread.start()

    try:
        while True:
            if any(proc.poll() is not None for proc in procs):
                for proc in procs:
                    code = proc.poll()
                    if code is not None:
                        print(f"[{'frontend' if proc is not backend else 'backend'}] exited with code {code}")
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        for proc in procs:
            if proc.poll() is None:
                proc.terminate()
        for proc in procs:
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        print("Stopped.")


if __name__ == "__main__":
    main()
