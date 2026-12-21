from html import escape

from django.utils import timezone

from google_integration.services import send_gmail_message,  fetch_latest_reply
from portal_access.models import BuyerPortalAccess



def sync_portal_reply(portal: BuyerPortalAccess, user=None) -> tuple[bool, bool]:
    """
    Fetches the latest Gmail reply for a portal record and updates it.
    Returns (found, is_new).
    """
    previous_reply_id = portal.reply_message_id or ""

    reply = fetch_latest_reply(
        thread_id=portal.gmail_thread_id,
        sent_message_id=portal.gmail_message_id,
        buyer_email=portal.buyer_email,
        user=user,
    )

    portal.last_reply_checked_at = timezone.now()
    update_fields = ["last_reply_checked_at", "updated_at"]

    found = bool(reply)
    is_new = False

    if reply:
        new_reply_id = reply.get("id", "")
        is_new = bool(new_reply_id and new_reply_id != previous_reply_id)

        portal.reply_received = True
        portal.reply_message_id = new_reply_id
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
    return found, is_new


# =======================================================================
# Send Buyer Portal Access Request Email via Google Integration
# =======================================================================
def send_buyer_portal_email(portal: BuyerPortalAccess, user=None) -> dict:
    region_label = "Emirate" if portal.is_uae else "State"
    region_value = portal.state_display or portal.country
    location_text = portal.location_display
    portal_label = portal.get_source_portal_display()
    docs = (
        portal.submitted_documents
        or "Trade License, TRN Certificate, ISO 9001, Company Profile"
    )

    subject = (
        f"Vendor Portal Access Request — Vortexen Industrial Solutions "
        f"({portal.buyer_company})"
    )
    body_text = (
        f"Dear {portal.buyer_company} Procurement Team,\n\n"
        f"Vortexen Industrial Solutions LLC would like to express our interest in registering "
        f"as an approved vendor on your {portal_label} e-procurement portal for {location_text}.\n\n"
        f"Request Summary:\n"
        f"- Buyer Authority: {portal.buyer_company}\n"
        f"- Country: {portal.country}\n"
        f"- {region_label}: {region_value}\n"
        f"- E-Procurement Portal: {portal_label}\n"
        f"- Submitted Documents: {docs}\n\n"
        f"Kindly verify our documentation and share the vendor portal access link / onboarding credentials.\n\n"
        f"Best regards,\n"
        f"Vortexen Industrial Solutions — Tenders & Procurement Desk\n"
    )
    body_html = f"""
    <div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; line-height: 1.6; max-width: 620px;">
      <h2 style="color: #0052CC; margin-bottom: 8px;">Vendor Portal Access Request</h2>
      <p>Dear <strong>{escape(portal.buyer_company)}</strong> Procurement Team,</p>
      <p>
        <strong>Vortexen Industrial Solutions LLC</strong> would like to express our interest in registering
        as an approved vendor on your <strong>{escape(portal_label)}</strong> e-procurement portal for
        <strong>{escape(location_text)}</strong>.
      </p>
      <table style="border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 14px;">
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Buyer Authority</td><td style="padding: 8px; border: 1px solid #e2e8f0;">{escape(portal.buyer_company)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Country</td><td style="padding: 8px; border: 1px solid #e2e8f0;">{escape(portal.country)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">{escape(region_label)}</td><td style="padding: 8px; border: 1px solid #e2e8f0;">{escape(region_value)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Source Portal</td><td style="padding: 8px; border: 1px solid #e2e8f0;">{escape(portal_label)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Submitted Documents</td><td style="padding: 8px; border: 1px solid #e2e8f0;">{escape(docs)}</td></tr>
      </table>
      <p>Kindly verify our documentation and share the vendor portal access link and onboarding credentials.</p>
      <p style="margin-top: 20px;">Best regards,<br/><strong>Vortexen Industrial Solutions</strong><br/>Tenders &amp; Procurement Desk</p>
    </div>
    """.strip()

    sent = send_gmail_message(
        to_email=portal.buyer_email,
        subject=subject,
        body_text=body_text,
        body_html=body_html,
        user=user,
    )
    portal.gmail_message_id = sent.get("message_id", "")
    portal.gmail_thread_id = sent.get("thread_id", "")
    portal.email_sent_from = sent.get("from_email", "")
    portal.email_sent_at = timezone.now()
    portal.save(
        update_fields=[
            "gmail_message_id",
            "gmail_thread_id",
            "email_sent_from",
            "email_sent_at",
            "updated_at",
        ]
    )
    return sent

