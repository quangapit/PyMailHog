"""Run PyMailHog backend + frontend from one file (local development)."""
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


def stream(prefix: str, proc: subprocess.Popen[str]) -> None:
    assert proc.stdout is not None
    for line in proc.stdout:
        print(f"[{prefix}] {line.rstrip()}")


def main() -> None:
    backend_python = BACKEND / ".venv" / "Scripts" / "python.exe"
    if not backend_python.exists():
        print("Backend venv not found at", backend_python)
        sys.exit(1)
    if not (FRONTEND / "node_modules").exists():
        print("Frontend node_modules not found. Run `npm install` in frontend first.")
        sys.exit(1)

    env = os.environ.copy()
    env["PYTHONPATH"] = str(BACKEND)

    backend = subprocess.Popen(
        [str(backend_python), "-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"],
        cwd=BACKEND,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )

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

    for prefix, proc in (("backend", backend), ("frontend", frontend)):
        thread = threading.Thread(target=stream, args=(prefix, proc), daemon=True)
        thread.start()

    try:
        while True:
            if backend.poll() is not None:
                print(f"[backend] exited with code {backend.returncode}")
                break
            if frontend.poll() is not None:
                print(f"[frontend] exited with code {frontend.returncode}")
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nShutting down backend + frontend...")
    finally:
        for proc in (backend, frontend):
            if proc.poll() is None:
                proc.terminate()
        for proc in (backend, frontend):
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        print("Stopped.")


if __name__ == "__main__":
    main()
