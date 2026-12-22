import secrets
from types import SimpleNamespace
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.http import HttpResponseRedirect
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from google_integration.services import (
    GmailConfigError,
    GmailSendError,
    build_google_login_authorize_url,
    clear_ephemeral_oauth_session,
    exchange_google_oauth_login,
    get_active_oauth_session,
    get_effective_google_oauth_config,
    is_google_oauth_configured,
    revoke_google_token,
    save_ephemeral_oauth_session,
    session_has_read_scope,
    session_has_send_scope,
)

_GOOGLE_STATE_SALT = "google-integration-oauth-state"


# =======================================================================
# Safe Frontend Redirect Helpers (Open-Redirect Protection)
# =======================================================================
def _get_frontend_base_url() -> str:
    raw = (getattr(settings, "FRONTEND_URL", "") or "http://localhost:3000").strip()
    return raw.rstrip("/") or "http://localhost:3000"


def _get_allowed_redirect_origins() -> set[tuple[str, str]]:
    origins: set[tuple[str, str]] = set()
    candidates = [_get_frontend_base_url()]
    candidates.extend(getattr(settings, "CORS_ALLOWED_ORIGINS", []) or [])
    for url in candidates:
        parsed = urlsplit((url or "").strip())
        if (
            parsed.scheme in ("http", "https")
            and parsed.netloc
            and parsed.username is None
            and parsed.password is None
        ):
            origins.add((parsed.scheme.lower(), parsed.netloc.lower()))
    return origins


def _is_safe_next_url(next_url: str) -> bool:
    if not next_url:
        return False
    cleaned = next_url.strip()
    if any(ch in cleaned for ch in ("\\", "\r", "\n", "\t")):
        return False
    # Relative path on the frontend (reject protocol-relative '//evil.com')
    if cleaned.startswith("/") and not cleaned.startswith("//"):
        return True

    parsed = urlsplit(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    if parsed.username is not None or parsed.password is not None:
        return False

    origin = (parsed.scheme.lower(), parsed.netloc.lower())
    if origin in _get_allowed_redirect_origins():
        return True

    # Allow local development hosts regardless of port
    if parsed.scheme.lower() == "http" and (parsed.hostname or "").lower() in (
        "localhost",
        "127.0.0.1",
    ):
        return True

    return False


def _build_safe_redirect_url(
    next_url: str = "",
    *,
    params: dict[str, str] | None = None,
) -> str:
    frontend_base = _get_frontend_base_url()
    default_target = f"{frontend_base}/?tab=settings"

    cleaned = (next_url or "").strip()
    if _is_safe_next_url(cleaned):
        if cleaned.startswith("/"):
            target = f"{frontend_base}{cleaned}"
        else:
            target = cleaned
    else:
        target = default_target

    if not params:
        return target

    parts = urlsplit(target)
    query_items = dict(parse_qsl(parts.query, keep_blank_values=True))
    query_items.setdefault("tab", "settings")
    query_items.update({k: v for k, v in params.items() if v is not None})
    return urlunsplit(
        (
            parts.scheme,
            parts.netloc,
            parts.path or "/",
            urlencode(query_items),
            parts.fragment,
        )
    )


# =======================================================================
# Google OAuth 2.0 Start / Connect View
# =======================================================================
class GoogleOAuthConnectView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        existing = get_active_oauth_session(
            user=request.user if request.user.is_authenticated else None
        )
        if existing and not session_has_send_scope(existing):
            revoke_google_token(
                existing.get("access_token") or existing.get("refresh_token") or ""
            )
            clear_ephemeral_oauth_session(
                user=request.user if request.user.is_authenticated else None
            )
            clear_ephemeral_oauth_session(user=None)

        raw_next = (request.query_params.get("next") or "").strip()
        safe_next = raw_next if _is_safe_next_url(raw_next) else ""

        state_payload = {
            "nonce": secrets.token_urlsafe(16),
            "user_id": request.user.pk if request.user.is_authenticated else None,
            "next": safe_next,
        }
        signed_state = signing.dumps(state_payload, salt=_GOOGLE_STATE_SALT)

        try:
            auth_url = build_google_login_authorize_url(signed_state)
        except GmailConfigError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if request.query_params.get("mode") == "json":
            return Response({"authorization_url": auth_url}, status=status.HTTP_200_OK)

        return HttpResponseRedirect(auth_url)


# =======================================================================
# Google OAuth 2.0 Callback View (Matches GOOGLE_OAUTH_REDIRECT_URI)
# =======================================================================
class GoogleOAuthCallbackView(APIView):
    permission_classes = [AllowAny]

    def _extract_next_from_state(self, raw_state: str) -> str:
        if not raw_state:
            return ""
        try:
            data = signing.loads(raw_state, salt=_GOOGLE_STATE_SALT, max_age=900)
            return (data.get("next") or "").strip()
        except signing.BadSignature:
            return ""

    def get(self, request):
        raw_state = (request.query_params.get("state") or "").strip()
        oauth_error = (request.query_params.get("error") or "").strip()
        if oauth_error:
            next_url = self._extract_next_from_state(raw_state)
            outcome = "cancelled" if oauth_error == "access_denied" else "error"
            return HttpResponseRedirect(
                _build_safe_redirect_url(
                    next_url,
                    params={"google_oauth": outcome, "oauth_error": oauth_error},
                )
            )

        code = (request.query_params.get("code") or "").strip()
        if not code or not raw_state:
            return HttpResponseRedirect(
                _build_safe_redirect_url(
                    "",
                    params={"google_oauth": "error", "oauth_error": "missing_code"},
                )
            )

        try:
            state_data = signing.loads(
                raw_state, salt=_GOOGLE_STATE_SALT, max_age=900
            )
        except signing.BadSignature:
            return HttpResponseRedirect(
                _build_safe_redirect_url(
                    "",
                    params={"google_oauth": "error", "oauth_error": "invalid_state"},
                )
            )

        next_url = (state_data.get("next") or "").strip()

        try:
            google_email, token_data = exchange_google_oauth_login(code)
        except (GmailConfigError, GmailSendError):
            return HttpResponseRedirect(
                _build_safe_redirect_url(
                    next_url,
                    params={
                        "google_oauth": "error",
                        "oauth_error": "token_exchange_failed",
                    },
                )
            )

        User = get_user_model()
        target_user = None
        state_uid = state_data.get("user_id")
        if state_uid:
            target_user = User.objects.filter(pk=state_uid).first()
        if target_user is None and request.user.is_authenticated:
            target_user = request.user
        if target_user is None:
            target_user = (
                User.objects.filter(email__iexact=google_email).first()
                or User.objects.filter(is_superuser=True).order_by("pk").first()
                or User.objects.order_by("pk").first()
                or SimpleNamespace(pk=1)
            )

        if not session_has_send_scope(token_data):
            revoke_google_token(token_data.get("access_token") or "")
            clear_ephemeral_oauth_session(user=target_user)
            clear_ephemeral_oauth_session(user=None)
            return HttpResponseRedirect(
                _build_safe_redirect_url(
                    next_url,
                    params={"google_oauth": "missing_scope"},
                )
            )

        save_ephemeral_oauth_session(target_user, google_email, token_data)

        return HttpResponseRedirect(
            _build_safe_redirect_url(
                next_url,
                params={"google_oauth": "connected"},
            )
        )


# =======================================================================
# Google OAuth Status & Disconnect Views
# =======================================================================
class GoogleOAuthStatusView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        cfg = get_effective_google_oauth_config()
        sess = get_active_oauth_session(
            user=request.user if request.user.is_authenticated else None
        )
        return Response(
            {
                "configured": is_google_oauth_configured(),
                "connected": bool(sess),
                "google_email": sess.get("google_email") if sess else None,
                "has_send_scope": session_has_send_scope(sess),
                "has_read_scope": session_has_read_scope(sess),
                "redirect_uri": cfg["redirect_uri"],
                "connect_url": request.build_absolute_uri("/api/auth/google/connect/"),
            },
            status=status.HTTP_200_OK,
        )


class GoogleOAuthDisconnectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        clear_ephemeral_oauth_session(user=request.user)
        return Response({"connected": False}, status=status.HTTP_200_OK)
