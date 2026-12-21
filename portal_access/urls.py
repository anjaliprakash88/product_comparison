from django.urls import path

from portal_access.views import (
    BuyerPortalAccessCheckReplyView,
    BuyerPortalAccessDetailView,
    BuyerPortalAccessListCreateView,
    BuyerPortalAccessSendEmailView,
)

# =======================================================================
# Buyer Portal Access API URLs
# =======================================================================
urlpatterns = [
    path(
        "portal-access/",
        BuyerPortalAccessListCreateView.as_view(),
        name="buyer-portal-list",
    ),
    path(
        "portal-access/<int:pk>/",
        BuyerPortalAccessDetailView.as_view(),
        name="buyer-portal-detail",
    ),
    path(
        "portal-access/<int:pk>/send-email/",
        BuyerPortalAccessSendEmailView.as_view(),
        name="buyer-portal-send-email",
    ),
    path(
        "portal-access/<int:pk>/check-reply/",
        BuyerPortalAccessCheckReplyView.as_view(),
        name="buyer-portal-check-reply",
    ),
]
