from django.urls import path

from google_integration.views import (
    GoogleOAuthCallbackView,
    GoogleOAuthConnectView,
    GoogleOAuthDisconnectView,
    GoogleOAuthStatusView,
)

# =======================================================================
# Google OAuth 2.0 & Gmail Integration API URLs
# =======================================================================
urlpatterns = [
    path(
        "auth/google/connect/",
        GoogleOAuthConnectView.as_view(),
        name="google-oauth-connect",
    ),
    path(
        "auth/google/callback/",
        GoogleOAuthCallbackView.as_view(),
        name="google-oauth-callback",
    ),
    path(
        "auth/google/status/",
        GoogleOAuthStatusView.as_view(),
        name="google-oauth-status",
    ),
    path(
        "auth/google/disconnect/",
        GoogleOAuthDisconnectView.as_view(),
        name="google-oauth-disconnect",
    ),
]
