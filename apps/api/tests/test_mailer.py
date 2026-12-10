import ssl
from email.message import EmailMessage

import pytest

from app import mailer


def test_smtp_uses_verified_starttls_and_sends(monkeypatch):
    captured = {}

    class SMTP:
        def __init__(self, host, port, timeout):
            captured.update(host=host, port=port, timeout=timeout)

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self, *, context):
            captured["verify_mode"] = context.verify_mode
            captured["check_hostname"] = context.check_hostname

        def send_message(self, message, *, from_addr, to_addrs):
            captured.update(subject=message["Subject"], from_addr=from_addr, to_addrs=to_addrs)

    monkeypatch.setenv("SMTP_HOST", "mail.example.test")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_STARTTLS", "true")
    monkeypatch.setenv("PUBLIC_APP_URL", "https://app.example.test")
    monkeypatch.setattr(mailer.smtplib, "SMTP", SMTP)
    message = EmailMessage()
    message["Subject"] = "Test"

    mailer.send_email(message, from_addr="sender@example.test", to_addrs=["recipient@example.test"])

    assert captured["verify_mode"] == ssl.CERT_REQUIRED
    assert captured["check_hostname"] is True
    assert captured["from_addr"] == "sender@example.test"
    assert captured["to_addrs"] == ["recipient@example.test"]


def test_smtp_rejects_plaintext_in_production(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "mail.example.test")
    monkeypatch.setenv("SMTP_PORT", "25")
    monkeypatch.setenv("SMTP_STARTTLS", "false")
    monkeypatch.setenv("PUBLIC_APP_URL", "https://app.example.test")

    with pytest.raises(ValueError, match="require STARTTLS"):
        mailer.send_email(EmailMessage(), from_addr="sender@example.test", to_addrs=["recipient@example.test"])
