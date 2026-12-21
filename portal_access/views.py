from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from common.pagination import StandardResultsPagination
from google_integration.services import (
    GmailConfigError,
    GmailNotConnectedError,
    GmailSendError,
    fetch_latest_reply,
)
from portal_access.models import BuyerPortalAccess
from portal_access.selectors import get_buyer_portal_access_queryset
from portal_access.serializers import BuyerPortalAccessSerializer
from portal_access.services import send_buyer_portal_email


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
        portal = serializer.save()
        _stamp_approval_if_needed(portal)

        send_email_flag = _parse_bool(request.data.get("send_email"), default=True)
        email_result = {
            "email_sent": False,
            "email_from": None,
            "email_message_id": "",
            "email_error": "",
        }
        if send_email_flag and portal.buyer_email:
            try:
                sent = send_buyer_portal_email(portal, user=request.user)
                email_result = {
                    "email_sent": True,
                    "email_from": sent["from_email"],
                    "email_message_id": sent["message_id"],
                    "email_error": "",
                }
            except (GmailNotConnectedError, GmailConfigError, GmailSendError) as exc:
                email_result["email_error"] = str(exc)
                email_result["connect_url"] = request.build_absolute_uri(
                    "/api/auth/google/connect/"
                )

        response_data = dict(serializer.data)
        response_data.update(email_result)
        headers = self.get_success_headers(serializer.data)
        return Response(response_data, status=status.HTTP_201_CREATED, headers=headers)


# =======================================================================
# Buyer Portal Access Retrieve, Update & Delete API View
# =======================================================================
class BuyerPortalAccessDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = BuyerPortalAccess.objects.all()
    serializer_class = BuyerPortalAccessSerializer
    permission_classes = [IsAuthenticated]

    def perform_update(self, serializer):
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
            reply = fetch_latest_reply(
                thread_id=portal.gmail_thread_id,
                sent_message_id=portal.gmail_message_id,
                buyer_email=portal.buyer_email,
                user=request.user,
            )
        except (GmailNotConnectedError, GmailConfigError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except GmailSendError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        portal.last_reply_checked_at = timezone.now()
        update_fields = ["last_reply_checked_at", "updated_at"]
        if reply:
            portal.reply_received = True
            portal.reply_message_id = reply.get("id", "")
            portal.reply_from = reply.get("from", "")
            portal.reply_subject = reply.get("subject", "")
            portal.reply_snippet = reply.get("snippet", "")
            portal.reply_body = reply.get("body", "")
            portal.reply_received_at = reply.get("received_at")
            update_fields.extend(
                [
                    "reply_received",
                    "reply_message_id",
                    "reply_from",
                    "reply_subject",
                    "reply_snippet",
                    "reply_body",
                    "reply_received_at",
                ]
            )
        portal.save(update_fields=update_fields)

        return Response(
            {
                "reply_found": bool(reply),
                "portal": BuyerPortalAccessSerializer(portal).data,
            },
            status=status.HTTP_200_OK,
        )
