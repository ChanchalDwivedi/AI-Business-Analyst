import os
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID, uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.engine import Connection, RowMapping

from app.account_recovery import hash_token, request_password_recovery, reset_account_password
from app.abuse_controls import enforce_rate_limit
from app.account_schemas import (
    Account,
    Contract,
    Credentials,
    PasswordConfirmation,
    PasswordReset,
    Preference,
    Profile,
    RecoveryRequest,
    RecoveryResult,
    SessionState,
)
from app.db.accounts import accounts, sessions
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body

router = APIRouter(prefix="/account", tags=["account"])
COOKIE = "analyst_session"
SESSION_LENGTH = timedelta(days=7)
PUBLIC_FIELDS = (accounts.c.email, accounts.c.appearance, accounts.c.display_name)
hasher = PasswordHasher(parallelism=2)
dummy_hash = hasher.hash(token_urlsafe())
def require_browser_write(request: Request) -> None:
    # A custom header cannot be sent cross-origin by browsers without a CORS preflight.
    if request.headers.get("x-analyst-write") != "1" or request.headers.get("sec-fetch-site") not in (None, "same-origin", "none"):
        raise ApiError(403, "forbidden", "This operation must be requested from the app.")


def limit_auth_attempts(request: Request) -> None:
    enforce_rate_limit(request, bucket="account-auth-ip", limit=20, window_seconds=60,
                       message="Too many sign-in attempts. Try again in a minute.")


def current_account(request: Request) -> RowMapping | None:
    token = request.cookies.get(COOKIE, "")
    if len(token) != 43:
        return None
    query = (
        select(accounts.c.id, *PUBLIC_FIELDS)
        .join(sessions, sessions.c.account_id == accounts.c.id)
        .where(sessions.c.token_hash == hash_token(token), sessions.c.expires_at > datetime.now(UTC))
    )
    with get_engine().connect() as connection:
        return connection.execute(query).mappings().one_or_none()


def require_account_id(user: Annotated[RowMapping | None, Depends(current_account)]) -> UUID:
    if user is None:
        raise ApiError(401, "authentication_required", "Sign in to continue.")
    return user["id"]


AccountId = Annotated[UUID, Depends(require_account_id)]


async def read_account_body(request: Request) -> bytes:
    return await read_bounded_body(request, 4096, "application/json")


AccountBody = Annotated[bytes, Depends(read_account_body)]


def read_account_input[T: Contract](raw: bytes, model: type[T], message: str) -> T:
    try:
        return model.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", message) from None


def read_credentials(raw: AccountBody) -> Credentials:
    return read_account_input(raw, Credentials, "Enter a valid email and a password of 12 to 128 characters.")


CredentialsInput = Annotated[Credentials, Depends(read_credentials)]


def secure_session_cookie() -> bool:
    return os.getenv("SESSION_COOKIE_SECURE", "true").lower() != "false"


def issue_session(connection: Connection, request: Request, response: Response, account_id: UUID) -> None:
    old_token = request.cookies.get(COOKIE, "")
    now = datetime.now(UTC)
    connection.execute(delete(sessions).where(sessions.c.expires_at <= now))
    if len(old_token) == 43:
        connection.execute(delete(sessions).where(sessions.c.token_hash == hash_token(old_token)))
    token = token_urlsafe(32)
    connection.execute(insert(sessions).values(token_hash=hash_token(token), account_id=account_id, expires_at=now + SESSION_LENGTH))
    response.set_cookie(
        COOKIE, token, max_age=int(SESSION_LENGTH.total_seconds()), httponly=True,
        secure=secure_session_cookie(), samesite="lax",
    )


def clear_session(response: Response) -> SessionState:
    response.delete_cookie(COOKIE, httponly=True, secure=secure_session_cookie(), samesite="lax")
    response.headers["Cache-Control"] = "no-store"
    return SessionState(account=None)


def session_state(response: Response, user: RowMapping | None) -> SessionState:
    response.headers["Cache-Control"] = "no-store"
    if user is None:
        return SessionState(account=None)
    return SessionState(
        account=Account(email=user["email"], appearance=user["appearance"], display_name=user["display_name"])
    )


@router.get("")
def get_session(response: Response, user: Annotated[RowMapping | None, Depends(current_account)]) -> SessionState:
    return session_state(response, user)


@router.post("/register", status_code=201, dependencies=[Depends(require_browser_write), Depends(limit_auth_attempts)])
def register(credentials: CredentialsInput, request: Request, response: Response) -> SessionState:
    enforce_rate_limit(request, bucket="account-auth-identity", identity=credentials.email.lower(),
                       limit=10, window_seconds=900,
                       message="Too many attempts for this email address. Try again later.")
    account_id = uuid4()
    password_hash = hasher.hash(credentials.password)
    with get_engine().begin() as connection:
        created = connection.execute(
            pg_insert(accounts).values(id=account_id, email=credentials.email, password_hash=password_hash)
            .on_conflict_do_nothing(index_elements=[accounts.c.email]).returning(*PUBLIC_FIELDS)
        ).mappings().one_or_none()
        if created is None:
            raise ApiError(409, "account_exists", "This email could not be registered. Try signing in.")
        issue_session(connection, request, response, account_id)
    return session_state(response, created)


@router.post("/login", dependencies=[Depends(require_browser_write), Depends(limit_auth_attempts)])
def login(credentials: CredentialsInput, request: Request, response: Response) -> SessionState:
    enforce_rate_limit(request, bucket="account-auth-identity", identity=credentials.email.lower(),
                       limit=10, window_seconds=900,
                       message="Too many attempts for this email address. Try again later.")
    with get_engine().connect() as connection:
        user = connection.execute(
            select(accounts.c.id, accounts.c.password_hash).where(accounts.c.email == credentials.email)
        ).mappings().one_or_none()
    stored_hash = user["password_hash"] if user else dummy_hash
    try:
        hasher.verify(stored_hash, credentials.password)
    except VerifyMismatchError:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect.") from None
    if user is None:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect.")
    updated_hash = hasher.hash(credentials.password) if hasher.check_needs_rehash(stored_hash) else None
    with get_engine().begin() as connection:
        # A reset that commits during verification must invalidate the old login attempt.
        verified_user = connection.execute(
            select(*PUBLIC_FIELDS)
            .where(accounts.c.id == user["id"], accounts.c.password_hash == stored_hash)
            .with_for_update()
        ).mappings().one_or_none()
        if verified_user is None:
            raise ApiError(401, "invalid_credentials", "Email or password is incorrect.")
        if updated_hash is not None:
            connection.execute(update(accounts).where(accounts.c.id == user["id"]).values(password_hash=updated_hash))
        issue_session(connection, request, response, user["id"])
    return session_state(response, verified_user)


@router.post("/logout", dependencies=[Depends(require_browser_write)])
def logout(request: Request, response: Response) -> SessionState:
    token = request.cookies.get(COOKIE, "")
    if len(token) == 43:
        with get_engine().begin() as connection:
            connection.execute(delete(sessions).where(sessions.c.token_hash == hash_token(token)))
    return clear_session(response)


@router.put("/appearance", dependencies=[Depends(require_browser_write)])
def set_preference(preference: Preference, account_id: AccountId, response: Response) -> SessionState:
    with get_engine().begin() as connection:
        user = connection.execute(
            update(accounts).where(accounts.c.id == account_id).values(appearance=preference.appearance).returning(*PUBLIC_FIELDS)
        ).mappings().one()
    return session_state(response, user)


@router.put("/profile", dependencies=[Depends(require_browser_write)])
def set_profile(raw: AccountBody, account_id: AccountId, response: Response) -> SessionState:
    profile = read_account_input(raw, Profile, "Enter a display name of 1 to 80 characters, or clear it.")
    with get_engine().begin() as connection:
        user = connection.execute(
            update(accounts).where(accounts.c.id == account_id).values(display_name=profile.display_name).returning(*PUBLIC_FIELDS)
        ).mappings().one()
    return session_state(response, user)


@router.post("/recovery", dependencies=[Depends(require_browser_write)])
def request_recovery(raw: AccountBody, background: BackgroundTasks, request: Request, response: Response) -> RecoveryResult:
    recovery = read_account_input(raw, RecoveryRequest, "Enter a valid email address.")
    enforce_rate_limit(request, bucket="account-recovery-ip", limit=20, window_seconds=60,
                       message="Too many recovery requests. Try again in a minute.")
    enforce_rate_limit(request, bucket="account-recovery-email", identity=recovery.email.lower(),
                       limit=3, window_seconds=3600,
                       message="Too many recovery requests for this email address. Try again later.")
    background.add_task(request_password_recovery, recovery.email)
    response.headers["Cache-Control"] = "no-store"
    return RecoveryResult()


@router.post("/reset", dependencies=[Depends(require_browser_write)])
def reset_password(raw: AccountBody, request: Request, response: Response) -> RecoveryResult:
    reset = read_account_input(raw, PasswordReset, "Enter a valid recovery token and a password of 12 to 128 characters.")
    enforce_rate_limit(request, bucket="account-reset-ip", limit=20, window_seconds=60,
                       message="Too many reset attempts. Try again in a minute.")
    if not reset_account_password(reset.token, reset.password, hasher):
        raise ApiError(400, "invalid_recovery_token", "This recovery link is invalid or expired.")
    response.headers["Cache-Control"] = "no-store"
    return RecoveryResult()


@router.post("/revoke-sessions", dependencies=[Depends(require_browser_write)])
def revoke_sessions(raw: AccountBody, account_id: AccountId, request: Request, response: Response) -> SessionState:
    confirmation = read_account_input(raw, PasswordConfirmation, "Enter a password of 12 to 128 characters.")
    enforce_rate_limit(request, bucket="account-revoke-ip", limit=20, window_seconds=60,
                       message="Too many password confirmations. Try again in a minute.")
    enforce_rate_limit(request, bucket="account-revoke-identity", identity=str(account_id),
                       limit=5, window_seconds=3600,
                       message="Too many password confirmations. Try again later.")
    with get_engine().connect() as connection:
        password_hash = connection.execute(
            select(accounts.c.password_hash).where(accounts.c.id == account_id)
        ).scalar_one_or_none()
    if password_hash is None:
        raise ApiError(401, "authentication_required", "Sign in to continue.")
    try:
        hasher.verify(password_hash, confirmation.password)
    except VerifyMismatchError:
        raise ApiError(401, "invalid_credentials", "The password is incorrect.") from None

    with get_engine().begin() as connection:
        locked_account = connection.execute(
            select(accounts.c.id)
            .where(accounts.c.id == account_id, accounts.c.password_hash == password_hash)
            .with_for_update()
        ).scalar_one_or_none()
        cookie_hash = hash_token(request.cookies.get(COOKIE, ""))
        current_session = connection.execute(
            select(sessions.c.account_id).where(
                sessions.c.account_id == account_id,
                sessions.c.token_hash == cookie_hash,
                sessions.c.expires_at > datetime.now(UTC),
            )
        ).scalar_one_or_none()
        if locked_account is None or current_session is None:
            raise ApiError(401, "authentication_required", "Sign in to continue.")
        connection.execute(delete(sessions).where(sessions.c.account_id == account_id))
    return clear_session(response)
