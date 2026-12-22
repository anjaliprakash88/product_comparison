from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from common.pagination import StandardResultsPagination
from google_integration.services import (
    GmailConfigError,
    GmailNotConnectedError,
    GmailSendError,
)
from portal_access.models import BuyerPortalAccess
from portal_access.selectors import get_buyer_portal_access_queryset
from portal_access.serializers import BuyerPortalAccessSerializer
from portal_access.services import (
    create_buyer_portal_access,
    send_buyer_portal_email,
    sync_portal_reply,
)


# =======================================================================
# Boolean Request Flag Parser
# =======================================================================
def _parse_bool(value, default=True) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() not in {"0", "false", "no", "off"}
    return default if value is None else bool(value)


# =======================================================================
# Stamp Approval Timestamp Helper
# =======================================================================
def _stamp_approval_if_needed(portal: BuyerPortalAccess) -> None:
    if (
        portal.request_status == BuyerPortalAccess.RequestStatus.APPROVED
        and not portal.approved_at
    ):
        portal.approved_at = timezone.now()
        portal.save(update_fields=["approved_at", "updated_at"])


# =======================================================================
# Buyer Portal Access List & Create API View
# =======================================================================
class BuyerPortalAccessListCreateView(generics.ListCreateAPIView):
    serializer_class = BuyerPortalAccessSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        qp = self.request.query_params
        return get_buyer_portal_access_queryset(
            country=qp.get("country"),
            source_portal=qp.get("source_portal"),
            request_status=qp.get("request_status"),
            search=qp.get("search"),
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        validated = dict(serializer.validated_data)
        mode = validated.pop("mode", "EMAIL_REQUEST")
        send_email_flag = _parse_bool(request.data.get("send_email"), default=True)

        try:
            portal, email_result = create_buyer_portal_access(
                payload=validated,
                mode=mode,
                user=request.user,
                send_email=send_email_flag,
            )
        except DjangoValidationError as exc:
            detail = (
                exc.message_dict if hasattr(exc, "message_dict") else {"detail": exc.messages}
            )
            return Response(detail, status=status.HTTP_400_BAD_REQUEST)

        if email_result.get("email_error"):
            email_result["connect_url"] = request.build_absolute_uri(
                "/api/auth/google/connect/"
            )

        out_serializer = self.get_serializer(portal)
        response_data = dict(out_serializer.data)
        response_data.update(email_result)
        headers = self.get_success_headers(out_serializer.data)
        return Response(response_data, status=status.HTTP_201_CREATED, headers=headers)


# =======================================================================
# Buyer Portal Access Retrieve, Update & Delete API View
# =======================================================================
class BuyerPortalAccessDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = BuyerPortalAccess.objects.all()
    serializer_class = BuyerPortalAccessSerializer
    permission_classes = [IsAuthenticated]

    def perform_update(self, serializer):
        serializer.validated_data.pop("mode", None)
        portal = serializer.save()
        _stamp_approval_if_needed(portal)


# =======================================================================
# Send Buyer Portal Access Email API View
# =======================================================================
class BuyerPortalAccessSendEmailView(generics.GenericAPIView):
    queryset = BuyerPortalAccess.objects.all()
    serializer_class = BuyerPortalAccessSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        portal = self.get_object()
        try:
            sent = send_buyer_portal_email(portal, user=request.user)
        except (GmailNotConnectedError, GmailConfigError) as exc:
            return Response(
                {
                    "detail": str(exc),
                    "email_sent": False,
                    "connect_url": request.build_absolute_uri(
                        "/api/auth/google/connect/"
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        except GmailSendError as exc:
            return Response(
                {
                    "detail": str(exc),
                    "email_sent": False,
                    "connect_url": request.build_absolute_uri(
                        "/api/auth/google/connect/"
                    ),
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "email_sent": True,
                "email_from": sent["from_email"],
                "email_to": sent["to_email"],
                "email_message_id": sent["message_id"],
                "email_thread_id": sent.get("thread_id", ""),
                "portal": BuyerPortalAccessSerializer(portal).data,
                "message": f"Access request email sent via Gmail ({sent['from_email']}) to {sent['to_email']}.",
            },
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Check Latest Gmail Reply for Buyer Portal Access API View
# =======================================================================
class BuyerPortalAccessCheckReplyView(generics.GenericAPIView):
    queryset = BuyerPortalAccess.objects.all()
    serializer_class = BuyerPortalAccessSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        portal = self.get_object()
        try:
            reply_found, is_new = sync_portal_reply(portal, user=request.user)
        except (GmailNotConnectedError, GmailConfigError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except GmailSendError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        return Response(
            {
                "reply_found": reply_found,
                "is_new_reply": is_new,
                "portal": BuyerPortalAccessSerializer(portal).data,
            },
            status=status.HTTP_200_OK,
        )
