from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone


@dataclass
class SmtpState:
    """Live counters for the SMTP listener, used by the status endpoints."""

    running: bool = False
    host: str = ""
    port: int = 0
    connections: int = 0
    total_connections: int = 0
    received: int = 0
    failed: int = 0
    started_at: datetime | None = None
    last_error: str = field(default="")

    def mark_started(self, host: str, port: int) -> None:
        self.running = True
        self.host = host
        self.port = port
        self.started_at = datetime.now(timezone.utc)
        self.connections = 0

    def mark_stopped(self) -> None:
        self.running = False
        self.connections = 0


smtp_state = SmtpState()
