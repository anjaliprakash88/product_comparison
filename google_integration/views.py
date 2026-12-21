from html import escape
import secrets
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.core import signing
from django.http import HttpResponse, HttpResponseRedirect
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

        state_payload = {
            "nonce": secrets.token_urlsafe(16),
            "user_id": request.user.pk if request.user.is_authenticated else None,
            "next": (request.query_params.get("next") or "").strip(),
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

    def get(self, request):
        oauth_error = request.query_params.get("error")
        if oauth_error:
            return Response(
                {"detail": f"Google authorization failed: {oauth_error}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        code = (request.query_params.get("code") or "").strip()
        raw_state = (request.query_params.get("state") or "").strip()
        if not code or not raw_state:
            return Response(
                {"detail": "Missing Google OAuth authorization code or state."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            state_data = signing.loads(
                raw_state, salt=_GOOGLE_STATE_SALT, max_age=900
            )
        except signing.BadSignature:
            return Response(
                {
                    "detail": "Invalid or expired Google OAuth state. Please try connecting again."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            google_email, token_data = exchange_google_oauth_login(code)
        except (GmailConfigError, GmailSendError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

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

        next_url = (state_data.get("next") or "").strip()

        if not session_has_send_scope(token_data):
            revoke_google_token(token_data.get("access_token") or "")
            clear_ephemeral_oauth_session(user=target_user)
            clear_ephemeral_oauth_session(user=None)

            retry_href = "/api/auth/google/connect/"
            if next_url:
                from urllib.parse import quote as url_quote

                retry_href = f"/api/auth/google/connect/?next={url_quote(next_url)}"

            safe_email = escape(google_email)
            warn_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Gmail Permission Required</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; background: #f8f6f1; color: #1b1f27; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }}
    .box {{ background: #fff; border: 1px solid #e5dfd3; border-left: 4px solid #8e3b3b; border-radius: 6px; padding: 32px 36px; max-width: 480px; box-shadow: 0 4px 20px rgba(0,0,0,0.05); }}
    h1 {{ font-size: 19px; margin: 0 0 10px; color: #8e3b3b; }}
    p {{ font-size: 14px; line-height: 1.6; color: #474c57; margin: 0 0 14px; }}
    a.btn {{ display: inline-block; background: #1e2a3d; color: #fff; text-decoration: none; padding: 10px 18px; border-radius: 4px; font-size: 13px; font-weight: 600; }}
  </style>
</head>
<body>
  <div class="box">
    <h1>Gmail Send Permission Not Checked</h1>
    <p>Signed in as <strong>{safe_email}</strong>, but the <strong>Send email on your behalf</strong> checkbox was not ticked on Google's permission screen.</p>
    <p>Click below and <strong>tick all checkboxes ("Select all")</strong> before clicking Continue:</p>
    <a class="btn" href="{escape(retry_href)}">Reconnect &amp; Tick Gmail Permissions</a>
  </div>
</body>
</html>"""
            return HttpResponse(warn_html, content_type="text/html; charset=utf-8")

        save_ephemeral_oauth_session(target_user, google_email, token_data)

        if next_url.startswith(("http://localhost:", "http://127.0.0.1:", "/")):
            return HttpResponseRedirect(next_url)

        safe_email = escape(google_email)
        html_page = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Google Gmail Connected</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; background: #f8f6f1; color: #1b1f27; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }}
    .box {{ background: #fff; border: 1px solid #e5dfd3; border-radius: 6px; padding: 32px 36px; max-width: 460px; box-shadow: 0 4px 20px rgba(0,0,0,0.05); }}
    h1 {{ font-size: 20px; margin: 0 0 10px; color: #3e6b52; }}
    p {{ font-size: 14px; line-height: 1.6; color: #474c57; margin: 0 0 12px; }}
    code {{ background: #f2eee5; padding: 2px 6px; border-radius: 4px; font-size: 13px; color: #1b1f27; }}
  </style>
</head>
<body>
  <div class="box">
    <h1>Google Gmail Connected</h1>
    <p>Active Gmail sender: <code>{safe_email}</code></p>
    <p>Your OAuth session is now stored in cache. You can close this tab and call <code>POST /api/portal-access/&lt;id&gt;/send-email/</code>.</p>
  </div>
</body>
</html>"""
        return HttpResponse(html_page, content_type="text/html; charset=utf-8")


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

