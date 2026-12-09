import logging
import os
import smtplib
import ssl
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from email.errors import HeaderParseError
from email.headerregistry import Address
from email.message import EmailMessage
from hashlib import sha256
from secrets import token_urlsafe
from typing import Self
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from app.db.accounts import accounts, recovery_tokens, sessions
from app.db.session import DatabaseConfigurationError, get_engine

logger = logging.getLogger(__name__)

RECOVERY_LENGTH = timedelta(minutes=20)


def hash_token(token: str) -> str:
    return sha256(token.encode()).hexdigest()


@dataclass(frozen=True)
class RecoveryMailer:
    origin: str
    host: str
    port: int
    sender: Address
    starttls: bool
    username: str
    password: str = field(repr=False)

    @classmethod
    def from_environment(cls) -> Self:
        origin = urlsplit(os.environ["PUBLIC_APP_URL"])
        if (
            not origin.hostname
            or origin.scheme not in ("http", "https")
            or origin.username is not None
            or origin.password is not None
            or origin.path not in ("", "/")
            or origin.query
            or origin.fragment
            or (origin.scheme == "http" and origin.hostname not in ("localhost", "127.0.0.1", "::1"))
        ):
            raise ValueError("Invalid public application origin.")
        if origin.port == 0:
            raise ValueError("Invalid public application port.")

        host = os.environ["SMTP_HOST"]
        port = int(os.environ["SMTP_PORT"])
        sender = Address(addr_spec=os.environ["SMTP_FROM"])
        starttls = os.getenv("SMTP_STARTTLS", "true").lower()
        username = os.getenv("SMTP_USERNAME", "")
        password = os.getenv("SMTP_PASSWORD", "")
        if not host or not 1 <= port <= 65535 or starttls not in ("true", "false"):
            raise ValueError("Invalid SMTP configuration.")
        if bool(username) != bool(password) or (username and starttls == "false"):
            raise ValueError("SMTP credentials require STARTTLS.")

        return cls(
            origin=f"{origin.scheme}://{origin.netloc}",
            host=host,
            port=port,
            sender=sender,
            starttls=starttls == "true",
            username=username,
            password=password,
        )

    def send(self, recipient: str, token: str) -> None:
        destination = Address(addr_spec=recipient)
        message = EmailMessage()
        message["Subject"] = "Reset your AI Business Analyst password"
        message["From"] = self.sender
        message["To"] = destination
        message.set_content(
            "Open this link to reset your password:\n\n"
            f"{self.origin}/settings#reset={token}\n\n"
            "This link expires in 20 minutes and can be used once. "
            "If you did not request a reset, you can ignore this message."
        )
        with smtplib.SMTP(self.host, self.port, timeout=5) as smtp:
            if self.starttls:
                smtp.starttls(context=ssl.create_default_context())
            if self.username:
                smtp.login(self.username, self.password)
            smtp.send_message(message, from_addr=self.sender.addr_spec, to_addrs=[destination.addr_spec])


def request_password_recovery(email: str) -> None:
    """Create one outstanding token per account and deliver it after the response."""
    try:
        mailer = RecoveryMailer.from_environment()
    except (HeaderParseError, KeyError, ValueError):
        logger.warning("Password recovery mail is not configured.")
        return

    token = token_urlsafe(32)
    token_hash = hash_token(token)
    try:
        with get_engine().begin() as connection:
            account_id = connection.execute(
                select(accounts.c.id).where(accounts.c.email == email).with_for_update()
            ).scalar_one_or_none()
            if account_id is None:
                return
            now = datetime.now(UTC)
            expires_at = now + RECOVERY_LENGTH
            created = connection.execute(
                insert(recovery_tokens)
                .values(account_id=account_id, token_hash=token_hash, expires_at=expires_at)
                .on_conflict_do_update(
                    index_elements=[recovery_tokens.c.account_id],
                    set_={"token_hash": token_hash, "expires_at": expires_at},
                    where=recovery_tokens.c.expires_at <= now,
                )
                .returning(recovery_tokens.c.account_id)
            ).scalar_one_or_none()
        if created is not None:
            deliver_token(mailer, email, token, token_hash)
    except (DatabaseConfigurationError, SQLAlchemyError) as error:
        logger.warning("Password recovery could not be processed (%s).", type(error).__name__)


def deliver_token(mailer: RecoveryMailer, email: str, token: str, token_hash: str) -> None:
    try:
        mailer.send(email, token)
    except (HeaderParseError, OSError, ValueError) as error:
        logger.warning("Password recovery mail could not be sent (%s).", type(error).__name__)
        with get_engine().begin() as connection:
            connection.execute(delete(recovery_tokens).where(recovery_tokens.c.token_hash == token_hash))


def reset_account_password(token: str, password: str, hasher: PasswordHasher) -> bool:
    token_hash = hash_token(token)
    with get_engine().connect() as connection:
        account_id = connection.execute(
            select(recovery_tokens.c.account_id).where(
                recovery_tokens.c.token_hash == token_hash,
                recovery_tokens.c.expires_at > datetime.now(UTC),
            )
        ).scalar_one_or_none()
    if account_id is None:
        return False

    password_hash = hasher.hash(password)
    with get_engine().begin() as connection:
        # Keep the same account lock order as login, recovery issuance, and revocation.
        connection.execute(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update())
        consumed = connection.execute(
            delete(recovery_tokens)
            .where(
                recovery_tokens.c.account_id == account_id,
                recovery_tokens.c.token_hash == token_hash,
                recovery_tokens.c.expires_at > datetime.now(UTC),
            )
            .returning(recovery_tokens.c.account_id)
        ).scalar_one_or_none()
        if consumed is None:
            return False
        connection.execute(update(accounts).where(accounts.c.id == account_id).values(password_hash=password_hash))
        connection.execute(delete(sessions).where(sessions.c.account_id == account_id))
    return True
