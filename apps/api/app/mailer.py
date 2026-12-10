"""Shared SMTP policy for account and scheduled notifications."""

import os
import smtplib
import ssl
from dataclasses import dataclass, field
from email.message import EmailMessage
from urllib.parse import urlsplit


@dataclass(frozen=True)
class SMTPSettings:
    host: str
    port: int
    starttls: bool
    username: str
    password: str = field(repr=False)

    @classmethod
    def from_environment(cls, *, tls_required: bool) -> "SMTPSettings":
        host = os.getenv("SMTP_HOST", "").strip()
        try:
            port = int(os.getenv("SMTP_PORT", "25"))
        except ValueError:
            raise ValueError("Invalid SMTP port.") from None
        starttls = os.getenv("SMTP_STARTTLS", "true").lower()
        username, password = os.getenv("SMTP_USERNAME", ""), os.getenv("SMTP_PASSWORD", "")
        if not host or not 1 <= port <= 65535 or starttls not in ("true", "false"):
            raise ValueError("Invalid SMTP configuration.")
        if bool(username) != bool(password) or ((tls_required or username) and starttls != "true"):
            raise ValueError("SMTP credentials and production delivery require STARTTLS.")
        return cls(host, port, starttls == "true", username, password)

    def send(self, message: EmailMessage, *, from_addr: str, to_addrs: list[str], timeout: int) -> None:
        with smtplib.SMTP(self.host, self.port, timeout=timeout) as server:
            if self.starttls:
                server.starttls(context=ssl.create_default_context())
            if self.username:
                server.login(self.username, self.password)
            server.send_message(message, from_addr=from_addr, to_addrs=to_addrs)


def send_email(
    message: EmailMessage, *, from_addr: str, to_addrs: list[str], timeout: int = 10,
) -> None:
    public_url = urlsplit(os.getenv("PUBLIC_APP_URL", "http://localhost"))
    settings = SMTPSettings.from_environment(tls_required=public_url.scheme == "https")
    settings.send(message, from_addr=from_addr, to_addrs=to_addrs, timeout=timeout)
