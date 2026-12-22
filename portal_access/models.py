from django.core.exceptions import ValidationError
from django.db import models


class BuyerPortalAccess(models.Model):
    """UAE Government / Utility Buyer E-Procurement Portal onboarding & access credentials."""

    class Emirate(models.TextChoices):
        ABU_DHABI = "ABU_DHABI", "Abu Dhabi"
        DUBAI = "DUBAI", "Dubai"
        SHARJAH = "SHARJAH", "Sharjah"
        AJMAN = "AJMAN", "Ajman"
        UMM_AL_QUWAIN = "UMM_AL_QUWAIN", "Umm Al Quwain"
        RAS_AL_KHAIMAH = "RAS_AL_KHAIMAH", "Ras Al Khaimah"
        FUJAIRAH = "FUJAIRAH", "Fujairah"

    class SourcePortal(models.TextChoices):
        ORACLE = "ORACLE", "Oracle E-Procurement"
        SAP_ARIBA = "SAP_ARIBA", "SAP Ariba"
        TEJARI = "TEJARI", "Tejari / UAE Portal"
        DIRECT_PORTAL = "DIRECT_PORTAL", "Direct Authority Portal"

    class RequestStatus(models.TextChoices):
        REQUEST_SENT = "REQUEST_SENT", "Request Sent (Interest Email)"
        DOCS_VERIFICATION = "DOCS_VERIFICATION", "Docs Under Verification"
        APPROVED = "APPROVED", "Approved (Access Active)"
        REJECTED = "REJECTED", "Rejected"

    country = models.CharField(max_length=100, default="UAE")
    state = models.CharField(max_length=100, blank=True, default="")
    emirate = models.CharField(
        max_length=30,
        choices=Emirate.choices,
        blank=True,
        default=Emirate.DUBAI,
    )
    buyer_company = models.CharField(
        max_length=200,
        help_text="Government / Utility Buyer (e.g. DEWA, ADDC/TAQA, SEWA, EtihadWE, ADNOC)",
    )
    source_portal = models.CharField(
        max_length=30,
        choices=SourcePortal.choices,
        default=SourcePortal.SAP_ARIBA,
    )
    buyer_email = models.EmailField(
        help_text="Buyer procurement email where seller sent interest request"
    )
    submitted_documents = models.TextField(
        blank=True,
        help_text="Documents submitted for verification (Trade License, TRN, ISO, ESMA, etc.)",
    )
    request_status = models.CharField(
        max_length=25,
        choices=RequestStatus.choices,
        default=RequestStatus.REQUEST_SENT,
    )
    portal_url = models.URLField(blank=True)
    portal_username = models.CharField(max_length=150, blank=True)
    portal_credentials_notes = models.TextField(blank=True)
    received_via = models.CharField(
        max_length=50,
        blank=True,
        default="",
        help_text="Source channel for direct portal credentials (e.g. Email, Phone, External Source)",
    )

    # Gmail OAuth email & reply tracking
    gmail_message_id = models.CharField(max_length=128, blank=True)
    gmail_thread_id = models.CharField(max_length=128, blank=True)
    email_sent_from = models.EmailField(blank=True)
    email_sent_at = models.DateTimeField(null=True, blank=True)
    reply_received = models.BooleanField(default=False)
    reply_message_id = models.CharField(max_length=128, blank=True)
    reply_from = models.CharField(max_length=255, blank=True)
    reply_subject = models.CharField(max_length=255, blank=True)
    reply_snippet = models.TextField(blank=True)
    reply_body = models.TextField(blank=True)
    reply_received_at = models.DateTimeField(null=True, blank=True)
    last_reply_checked_at = models.DateTimeField(null=True, blank=True)

    requested_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-requested_at"]

    @staticmethod
    def _is_uae(country_val: str) -> bool:
        return (country_val or "").strip().upper() in {"UAE", "UNITED ARAB EMIRATES", "AE"}

    @staticmethod
    def _normalize_emirate_code(val: str) -> str:
        if not val:
            return ""
        cleaned = val.strip().upper().replace(" ", "_").replace("-", "_")
        valid_codes = {c for c, _ in BuyerPortalAccess.Emirate.choices}
        if cleaned in valid_codes:
            return cleaned
        label_map = {label.upper(): code for code, label in BuyerPortalAccess.Emirate.choices}
        return label_map.get(val.strip().upper(), "")

    @property
    def is_uae(self) -> bool:
        return self._is_uae(self.country)

    @property
    def state_display(self) -> str:
        if self.is_uae and self.emirate:
            return self.get_emirate_display()
        return (self.state or "").strip()

    @property
    def location_display(self) -> str:
        region = self.state_display
        country = (self.country or "").strip()
        return f"{region}, {country}" if region and country else (region or country)

    def _normalize_location(self, *, strict: bool):
        country_raw = (self.country or "").strip()
        if self._is_uae(country_raw):
            self.country = "UAE"
            code = self._normalize_emirate_code(self.state) or self._normalize_emirate_code(self.emirate)
            if not code:
                if strict:
                    raise ValidationError({"state": "Emirate is required when Country is UAE."})
                return
            self.state = code
            self.emirate = code
        else:
            self.country = country_raw or ("UAE" if strict else "")
            self.state = (self.state or "").strip()
            if strict and not self.state:
                raise ValidationError({"state": "State is required for the selected country."})
            self.emirate = ""

    def clean(self):
        super().clean()
        self._normalize_location(strict=True)

    def save(self, *args, **kwargs):
        self._normalize_location(strict=False)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.buyer_company} ({self.location_display} - {self.get_source_portal_display()})"