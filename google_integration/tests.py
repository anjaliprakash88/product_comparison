from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import signing
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from google_integration.services import (
    GMAIL_READONLY_SCOPE,
    GMAIL_SEND_SCOPE,
    clear_ephemeral_oauth_session,
    get_active_oauth_session,
)
from google_integration.views import _GOOGLE_STATE_SALT


# =======================================================================
# Google OAuth Post-Authorization Redirect Tests
# =======================================================================
@override_settings(
    FRONTEND_URL="https://productcomparisonfrontend.vercel.app",
    CORS_ALLOWED_ORIGINS=["https://productcomparisonfrontend.vercel.app"],
)
class GoogleOAuthRedirectTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            username="oauth_redirect_tester",
            password="testpassword123",
            email="tester@example.com",
        )
        self.client = APIClient(HTTP_HOST="127.0.0.1")
        clear_ephemeral_oauth_session(user=self.user)
        clear_ephemeral_oauth_session(user=None)

    def tearDown(self):
        clear_ephemeral_oauth_session(user=self.user)
        clear_ephemeral_oauth_session(user=None)

    def _make_state(self, next_url: str = "") -> str:
        return signing.dumps(
            {"nonce": "testnonce", "user_id": self.user.pk, "next": next_url},
            salt=_GOOGLE_STATE_SALT,
        )

    @patch("google_integration.views.exchange_google_oauth_login")
    def test_callback_redirects_to_frontend_url_settings_on_success(
        self, mock_exchange
    ):
        mock_exchange.return_value = (
            "sender@gmail.com",
            {
                "access_token": "tok-access",
                "refresh_token": "tok-refresh",
                "scope": f"{GMAIL_SEND_SCOPE} {GMAIL_READONLY_SCOPE}",
                "expires_in": 3600,
            },
        )
        state = self._make_state(
            "https://productcomparisonfrontend.vercel.app/?tab=settings"
        )
        res = self.client.get(
            f"/api/auth/google/callback/?code=valid-code&state={state}"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=connected",
        )
        sess = get_active_oauth_session(user=self.user)
        self.assertIsNotNone(sess)
        self.assertEqual(sess["google_email"], "sender@gmail.com")
        self.assertEqual(sess["refresh_token"], "tok-refresh")

    @patch("google_integration.views.exchange_google_oauth_login")
    def test_callback_defaults_to_frontend_url_when_next_missing(
        self, mock_exchange
    ):
        mock_exchange.return_value = (
            "sender@gmail.com",
            {
                "access_token": "tok-access",
                "refresh_token": "tok-refresh",
                "scope": f"{GMAIL_SEND_SCOPE} {GMAIL_READONLY_SCOPE}",
                "expires_in": 3600,
            },
        )
        state = self._make_state("")
        res = self.client.get(
            f"/api/auth/google/callback/?code=valid-code&state={state}"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=connected",
        )

    @patch("google_integration.views.exchange_google_oauth_login")
    def test_callback_allows_localhost_redirect(self, mock_exchange):
        mock_exchange.return_value = (
            "sender@gmail.com",
            {
                "access_token": "tok-access",
                "refresh_token": "tok-refresh",
                "scope": f"{GMAIL_SEND_SCOPE} {GMAIL_READONLY_SCOPE}",
                "expires_in": 3600,
            },
        )
        state = self._make_state("http://localhost:3000/?tab=settings")
        res = self.client.get(
            f"/api/auth/google/callback/?code=valid-code&state={state}"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "http://localhost:3000/?tab=settings&google_oauth=connected",
        )

    @patch("google_integration.views.exchange_google_oauth_login")
    def test_open_redirect_is_blocked_and_falls_back_to_frontend_url(
        self, mock_exchange
    ):
        mock_exchange.return_value = (
            "sender@gmail.com",
            {
                "access_token": "tok-access",
                "refresh_token": "tok-refresh",
                "scope": f"{GMAIL_SEND_SCOPE} {GMAIL_READONLY_SCOPE}",
                "expires_in": 3600,
            },
        )
        for malicious in (
            "https://evil.example.com/?tab=settings",
            "//evil.example.com/phish",
            "javascript:alert(1)",
            "https://productcomparisonfrontend.vercel.app.evil.com/",
        ):
            state = self._make_state(malicious)
            res = self.client.get(
                f"/api/auth/google/callback/?code=valid-code&state={state}"
            )
            self.assertEqual(res.status_code, 302)
            self.assertEqual(
                res["Location"],
                "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=connected",
            )

    def test_oauth_cancellation_redirects_gracefully(self):
        state = self._make_state(
            "https://productcomparisonfrontend.vercel.app/?tab=settings"
        )
        res = self.client.get(
            f"/api/auth/google/callback/?error=access_denied&state={state}"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=cancelled&oauth_error=access_denied",
        )

    def test_invalid_state_redirects_gracefully(self):
        res = self.client.get(
            "/api/auth/google/callback/?code=abc&state=tampered-state"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=error&oauth_error=invalid_state",
        )

    @patch("google_integration.views.revoke_google_token")
    @patch("google_integration.views.exchange_google_oauth_login")
    def test_missing_send_scope_revokes_and_redirects(
        self, mock_exchange, mock_revoke
    ):
        mock_exchange.return_value = (
            "sender@gmail.com",
            {
                "access_token": "tok-no-send",
                "scope": GMAIL_READONLY_SCOPE,
                "expires_in": 3600,
            },
        )
        state = self._make_state(
            "https://productcomparisonfrontend.vercel.app/?tab=settings"
        )
        res = self.client.get(
            f"/api/auth/google/callback/?code=valid-code&state={state}"
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            res["Location"],
            "https://productcomparisonfrontend.vercel.app/?tab=settings&google_oauth=missing_scope",
        )
        mock_revoke.assert_called_once_with("tok-no-send")
        self.assertIsNone(get_active_oauth_session(user=self.user))

