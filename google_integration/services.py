import base64
from datetime import datetime, timedelta, timezone as dt_timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import parseaddr, parsedate_to_datetime
import html
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core import signing
from django.core.cache import caches
from django.utils import timezone

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
GMAIL_THREAD_URL = (
    "https://gmail.googleapis.com/gmail/v1/users/me/threads/{thread_id}?format=full"
)
GMAIL_MESSAGES_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
GMAIL_MESSAGE_DETAIL_URL = (
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/{message_id}?format=full"
)

GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"

GOOGLE_OAUTH_SCOPES = [
    "openid",
    "email",
    "profile",
    GMAIL_SEND_SCOPE,
    GMAIL_READONLY_SCOPE,
]

_OAUTH_CACHE_SALT = "vortexen-ephemeral-oauth-session"
_WORKSPACE_CACHE_KEY = "oauth:workspace_active"


# =======================================================================
# Google OAuth & Gmail Exceptions
# =======================================================================
class GmailConfigError(Exception):
    """Raised when Google OAuth client credentials are not configured."""


class GmailNotConnectedError(Exception):
    """Raised when no Google OAuth session is active."""


class GmailSendError(Exception):
    """Raised when Google OAuth token exchange or Gmail API call fails."""


# =======================================================================
# OAuth Cache & Configuration Helpers
# =======================================================================
def _oauth_cache():
    return caches["oauth"]


def _user_cache_key(user_id: int) -> str:
    return f"oauth:user:{user_id}"


def get_effective_google_oauth_config() -> dict:
    return {
        "client_id": (settings.GOOGLE_OAUTH_CLIENT_ID or "").strip(),
        "client_secret": (settings.GOOGLE_OAUTH_CLIENT_SECRET or "").strip(),
        "redirect_uri": (settings.GOOGLE_OAUTH_REDIRECT_URI or "").strip(),
        "frontend_url": (settings.FRONTEND_URL or "http://localhost:3000")
        .rstrip("/")
        .strip(),
        "default_from_email": (settings.DEFAULT_FROM_EMAIL or "").strip(),
    }


def is_google_oauth_configured() -> bool:
    cfg = get_effective_google_oauth_config()
    return bool(cfg["client_id"] and cfg["client_secret"])


# =======================================================================
# Google OAuth 2.0 Authorization & Token Exchange
# =======================================================================
def build_google_login_authorize_url(state: str) -> str:
    cfg = get_effective_google_oauth_config()
    if not (cfg["client_id"] and cfg["client_secret"]):
        raise GmailConfigError(
            "Google OAuth is not configured on the server. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET."
        )
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "response_type": "code",
        "scope": " ".join(GOOGLE_OAUTH_SCOPES),
        "access_type": "offline",
        "prompt": "select_account consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def _http_json(
    url: str,
    method: str = "GET",
    data: bytes | None = None,
    headers: dict | None = None,
) -> dict:
    req = Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            err_json = json.loads(body)
            detail = (
                err_json.get("error_description")
                or (
                    err_json.get("error", {}).get("message")
                    if isinstance(err_json.get("error"), dict)
                    else err_json.get("error")
                )
                or body
            )
        except Exception:
            detail = body or str(exc)
        raise GmailSendError(f"Google API error ({exc.code}): {detail}") from exc
    except URLError as exc:
        raise GmailSendError(
            f"Network error contacting Google API: {exc.reason}"
        ) from exc


def revoke_google_token(token: str) -> None:
    if not token:
        return
    try:
        req = Request(
            GOOGLE_REVOKE_URL,
            data=urlencode({"token": token}).encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        urlopen(req, timeout=5).read()
    except Exception:
        pass


def exchange_code_for_tokens(code: str) -> dict:
    cfg = get_effective_google_oauth_config()
    if not (cfg["client_id"] and cfg["client_secret"]):
        raise GmailConfigError("Google OAuth client credentials are missing.")
    payload = urlencode(
        {
            "code": code,
            "client_id": cfg["client_id"],
            "client_secret": cfg["client_secret"],
            "redirect_uri": cfg["redirect_uri"],
            "grant_type": "authorization_code",
        }
    ).encode("utf-8")
    return _http_json(
        GOOGLE_TOKEN_URL,
        method="POST",
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )


def fetch_verified_google_email(access_token: str) -> str:
    userinfo = _http_json(
        GOOGLE_USERINFO_URL,
        method="GET",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    email = (userinfo.get("email") or "").strip().lower()
    verified = userinfo.get("verified_email", True)
    if not email:
        raise GmailSendError("Google account did not provide an email address.")
    if not verified:
        raise GmailSendError("Your Google email address is not verified.")
    return email


def exchange_google_oauth_login(code: str) -> tuple[str, dict]:
    token_data = exchange_code_for_tokens(code)
    access_token = token_data.get("access_token", "")
    if not access_token:
        raise GmailSendError("Google OAuth response did not include an access token.")
    email = fetch_verified_google_email(access_token)
    return email, token_data


# =======================================================================
# Ephemeral OAuth Session Management
# =======================================================================
def save_ephemeral_oauth_session(user, google_email: str, token_data: dict) -> dict:
    access_token = token_data.get("access_token", "")
    if not access_token:
        raise GmailSendError("Google OAuth response did not include an access token.")

    expires_in = int(token_data.get("expires_in", 3600))
    expires_at = (timezone.now() + timedelta(seconds=expires_in)).isoformat()
    existing = get_active_oauth_session(user=user)
    refresh_token = token_data.get("refresh_token") or (
        existing.get("refresh_token", "") if existing else ""
    )
    scope = token_data.get("scope") or " ".join(GOOGLE_OAUTH_SCOPES)

    session_data = {
        "user_id": user.pk,
        "google_email": google_email,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_expires_at": expires_at,
        "scope": scope,
    }
    signed_blob = signing.dumps(session_data, salt=_OAUTH_CACHE_SALT)
    cache = _oauth_cache()
    cache.set(_user_cache_key(user.pk), signed_blob)
    cache.set(_WORKSPACE_CACHE_KEY, signed_blob)
    return session_data


def _load_signed_session(key: str) -> dict | None:
    raw = _oauth_cache().get(key)
    if not raw:
        return None
    try:
        data = signing.loads(raw, salt=_OAUTH_CACHE_SALT)
        return data if isinstance(data, dict) else None
    except signing.BadSignature:
        return None


def get_active_oauth_session(user=None) -> dict | None:
    if user is not None and getattr(user, "pk", None) is not None:
        sess = _load_signed_session(_user_cache_key(user.pk))
        if sess:
            return sess
    return _load_signed_session(_WORKSPACE_CACHE_KEY)


def clear_ephemeral_oauth_session(user=None) -> None:
    cache = _oauth_cache()
    if user is not None and getattr(user, "pk", None) is not None:
        cache.delete(_user_cache_key(user.pk))
        workspace = _load_signed_session(_WORKSPACE_CACHE_KEY)
        if workspace and workspace.get("user_id") == user.pk:
            cache.delete(_WORKSPACE_CACHE_KEY)
    else:
        cache.delete(_WORKSPACE_CACHE_KEY)


def session_has_send_scope(session_data: dict | None) -> bool:
    if not session_data or not session_data.get("scope"):
        return False
    granted = set(str(session_data["scope"]).split())
    return (
        GMAIL_SEND_SCOPE in granted
        or "https://mail.google.com/" in granted
        or "https://www.googleapis.com/auth/gmail.modify" in granted
    )


def session_has_read_scope(session_data: dict | None) -> bool:
    if not session_data or not session_data.get("scope"):
        return False
    granted = set(str(session_data["scope"]).split())
    return (
        GMAIL_READONLY_SCOPE in granted
        or "https://mail.google.com/" in granted
        or "https://www.googleapis.com/auth/gmail.modify" in granted
    )


def _ensure_valid_access_token(session_data: dict) -> str:
    now = timezone.now()
    expires_raw = session_data.get("token_expires_at", "")
    expires_at = None
    if expires_raw:
        try:
            expires_at = datetime.fromisoformat(expires_raw)
            if timezone.is_naive(expires_at):
                expires_at = timezone.make_aware(expires_at, dt_timezone.utc)
        except ValueError:
            expires_at = None

    if expires_at and expires_at > now + timedelta(seconds=60):
        return session_data["access_token"]

    refresh_token = session_data.get("refresh_token", "")
    if not refresh_token:
        if expires_at and expires_at > now:
            return session_data["access_token"]
        raise GmailNotConnectedError(
            "Your Google session expired. Sign in with Google again or reconnect in Settings."
        )

    cfg = get_effective_google_oauth_config()
    if not (cfg["client_id"] and cfg["client_secret"]):
        raise GmailConfigError("Google OAuth client credentials are missing.")

    payload = urlencode(
        {
            "client_id": cfg["client_id"],
            "client_secret": cfg["client_secret"],
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
    ).encode("utf-8")

    refreshed = _http_json(
        GOOGLE_TOKEN_URL,
        method="POST",
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    new_access = refreshed.get("access_token", "")
    if not new_access:
        raise GmailSendError("Failed to refresh Google OAuth access token.")

    expires_in = int(refreshed.get("expires_in", 3600))
    session_data["access_token"] = new_access
    session_data["token_expires_at"] = (
        timezone.now() + timedelta(seconds=expires_in)
    ).isoformat()

    signed_blob = signing.dumps(session_data, salt=_OAUTH_CACHE_SALT)
    cache = _oauth_cache()
    if session_data.get("user_id"):
        cache.set(_user_cache_key(session_data["user_id"]), signed_blob)
    cache.set(_WORKSPACE_CACHE_KEY, signed_blob)
    return new_access


# =======================================================================
# Gmail API Message Sending & Reply Reading
# =======================================================================
def send_gmail_message(
    to_email: str,
    subject: str,
    body_text: str,
    body_html: str | None = None,
    user=None,
) -> dict:
    session_data = get_active_oauth_session(user=user)
    if not session_data:
        raise GmailNotConnectedError(
            "Google Gmail is not connected. Sign in with Google or connect Google Gmail in Settings."
        )

    access_token = _ensure_valid_access_token(session_data)
    from_email = session_data["google_email"]

    if body_html:
        msg = MIMEMultipart("alternative")
        msg.attach(MIMEText(body_text, "plain", "utf-8"))
        msg.attach(MIMEText(body_html, "html", "utf-8"))
    else:
        msg = MIMEText(body_text, "plain", "utf-8")

    msg["To"] = to_email
    msg["From"] = from_email
    msg["Subject"] = subject

    raw_b64 = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
    payload = json.dumps({"raw": raw_b64}).encode("utf-8")

    result = _http_json(
        GMAIL_SEND_URL,
        method="POST",
        data=payload,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
    )
    return {
        "sent": True,
        "from_email": from_email,
        "to_email": to_email,
        "message_id": result.get("id", ""),
        "thread_id": result.get("threadId", ""),
    }


def _decode_b64url(data: str) -> str:
    if not data:
        return ""
    padded = data + "=" * (-len(data) % 4)
    try:
        return base64.urlsafe_b64decode(padded.encode("ascii")).decode(
            "utf-8", errors="replace"
        )
    except Exception:
        return ""


def _strip_html(raw_html: str) -> str:
    text = re.sub(
        r"<(script|style)[^>]*>.*?</\1>",
        "",
        raw_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</p>", "\n\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    return html.unescape(text).strip()


def _extract_body_from_payload(payload: dict) -> str:
    if not payload:
        return ""
    mime_type = payload.get("mimeType", "")
    body_data = payload.get("body", {}).get("data", "")
    if mime_type == "text/plain" and body_data:
        return _decode_b64url(body_data).strip()

    parts = payload.get("parts") or []
    plain_candidates: list[str] = []
    html_candidates: list[str] = []

    def walk(part_list):
        for part in part_list:
            mt = part.get("mimeType", "")
            bd = part.get("body", {}).get("data", "")
            if mt == "text/plain" and bd:
                plain_candidates.append(_decode_b64url(bd).strip())
            elif mt == "text/html" and bd:
                html_candidates.append(_strip_html(_decode_b64url(bd)))
            if part.get("parts"):
                walk(part["parts"])

    walk(parts)
    if plain_candidates:
        return "\n\n".join(p for p in plain_candidates if p).strip()
    if html_candidates:
        return "\n\n".join(h for h in html_candidates if h).strip()
    if mime_type == "text/html" and body_data:
        return _strip_html(_decode_b64url(body_data))
    return ""


def _parse_gmail_message(msg: dict) -> dict:
    payload = msg.get("payload", {})
    headers_map = {
        h.get("name", "").lower(): h.get("value", "")
        for h in payload.get("headers", [])
    }
    from_raw = headers_map.get("from", "")
    _, from_addr = parseaddr(from_raw)
    subject = headers_map.get("subject", "")
    date_raw = headers_map.get("date", "")

    received_dt = None
    if date_raw:
        try:
            parsed = parsedate_to_datetime(date_raw)
            if parsed is not None:
                if timezone.is_naive(parsed):
                    parsed = timezone.make_aware(
                        parsed, timezone.get_current_timezone()
                    )
                received_dt = parsed
        except Exception:
            received_dt = None
    if received_dt is None and msg.get("internalDate"):
        try:
            ms = int(msg["internalDate"])
            received_dt = datetime.fromtimestamp(ms / 1000.0, tz=dt_timezone.utc)
        except Exception:
            received_dt = timezone.now()

    snippet = html.unescape(msg.get("snippet", "")).strip()
    body = _extract_body_from_payload(payload) or snippet

    return {
        "id": msg.get("id", ""),
        "thread_id": msg.get("threadId", ""),
        "from": from_raw,
        "from_email": (from_addr or "").lower(),
        "subject": subject,
        "snippet": snippet,
        "body": body,
        "received_at": received_dt,
    }


def fetch_latest_reply(
    thread_id: str = "",
    sent_message_id: str = "",
    buyer_email: str = "",
    user=None,
) -> dict | None:
    session_data = get_active_oauth_session(user=user)
    if not session_data:
        raise GmailNotConnectedError(
            "Google Gmail is not connected. Sign in with Google or connect in Settings."
        )

    if not session_has_read_scope(session_data):
        raise GmailSendError(
            "Your Google session does not have Gmail read permission. Sign in with Google again or reconnect in Settings."
        )

    access_token = _ensure_valid_access_token(session_data)
    headers = {"Authorization": f"Bearer {access_token}"}
    own_email = (session_data.get("google_email") or "").lower()

    messages_raw: list[dict] = []
    if thread_id:
        thread_data = _http_json(
            GMAIL_THREAD_URL.format(thread_id=quote(thread_id)),
            method="GET",
            headers=headers,
        )
        messages_raw = thread_data.get("messages", [])
    elif buyer_email:
        query = f"from:{buyer_email}"
        list_url = f'{GMAIL_MESSAGES_URL}?{urlencode({"q": query, "maxResults": 5})}'
        list_data = _http_json(list_url, method="GET", headers=headers)
        for item in list_data.get("messages", []):
            mid = item.get("id")
            if mid:
                detail = _http_json(
                    GMAIL_MESSAGE_DETAIL_URL.format(message_id=quote(mid)),
                    method="GET",
                    headers=headers,
                )
                messages_raw.append(detail)

    replies: list[dict] = []
    for raw_msg in messages_raw:
        parsed = _parse_gmail_message(raw_msg)
        if sent_message_id and parsed["id"] == sent_message_id:
            continue
        if own_email and parsed["from_email"] == own_email:
            continue
        if not thread_id and buyer_email and buyer_email.lower() not in parsed["from_email"]:
            continue
        replies.append(parsed)

    if not replies:
        return None

    replies.sort(key=lambda r: r["received_at"] or timezone.now())
    return replies[-1]

