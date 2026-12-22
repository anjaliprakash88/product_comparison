from django.conf import settings
from django.db import models

from accreditations.models import ApprovalRequirement
from portal_access.models import BuyerPortalAccess
from products.models import Product, ProductCategory, ProductClassification
from specifications.models import CategoryAttribute


# =======================================================================
# Tender Master Model
# =======================================================================
class Tender(models.Model):
    class TenderType(models.TextChoices):
        RFQ   = "RFQ", "Request for Quotation"
        RFP   = "RFP", "Request for Proposal"
        RFI   = "RFI", "Request for Information"
        ITT   = "ITT", "Invitation to Tender"
        RFT   = "RFT", "Request for Tender"
        EOI   = "EOI", "Expression of Interest"
        OTHER = "OTHER", "Other"

    class Status(models.TextChoices):
        DRAFT        = "draft", "Draft"
        UNDER_REVIEW = "under_review", "Under Review"
        SOURCING     = "sourcing", "Sourcing"
        COMPARING    = "comparing", "Comparing"
        SELECTED     = "selected", "Selected"
        SUBMITTED    = "submitted", "Submitted"

    buyer_portal = models.ForeignKey(
        BuyerPortalAccess,
        on_delete=models.PROTECT,
        related_name="tenders",
    )
    tender_number = models.CharField(max_length=120, unique=True)
    tender_type = models.CharField(
        max_length=20,
        choices=TenderType.choices,
        default=TenderType.RFQ,
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    reference_url = models.URLField(blank=True)
    issued_date = models.DateField(null=True, blank=True)
    deadline_date = models.DateField(null=True, blank=True)
    currency = models.CharField(max_length=10, blank=True, default="AED")
    source_method = models.CharField(max_length=50, default="Manual Entry")
    status = models.CharField(
        max_length=30,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    requires_boq = models.BooleanField(default=True)
    requires_product_sourcing = models.BooleanField(default=True)
    requires_product_comparison = models.BooleanField(default=True)
    requires_commercial_quotation = models.BooleanField(default=True)
    type_requirements_data = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_tenders",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.tender_number} - {self.title}"


# =======================================================================
# Tender Supporting Document Model (BOQ / Spec / Technical / Terms)
# =======================================================================
class TenderDocument(models.Model):
    class DocType(models.TextChoices):
        SPECIFICATION       = "specification", "Specification PDF"
        BOQ                 = "boq", "BOQ"
        TECHNICAL           = "technical", "Technical Requirements"
        TERMS               = "terms", "Terms and Conditions"
        OTHER               = "other", "Other Supporting Documents"
        FINAL_QUOTATION     = "final_quotation", "Final Quotation"
        SUBMISSION_DOCUMENT = "submission_document", "Submission Document"

    tender = models.ForeignKey(
        Tender,
        on_delete=models.CASCADE,
        related_name="documents",
    )
    doc_type = models.CharField(
        max_length=40,
        choices=DocType.choices,
        default=DocType.OTHER,
    )
    title = models.CharField(max_length=255, blank=True)
    file = models.FileField(upload_to="tender_documents/")
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-uploaded_at", "-id"]

    def __str__(self):
        return f"{self.tender.tender_number} [{self.get_doc_type_display()}]"


# =======================================================================
# Tender BOQ Line-Item Requirement Model
# =======================================================================
class TenderRequirement(models.Model):
    tender = models.ForeignKey(
        Tender,
        on_delete=models.CASCADE,
        related_name="requirements",
    )
    boq_number = models.CharField(max_length=50)
    required_product_name = models.CharField(max_length=255)
    category = models.ForeignKey(
        ProductCategory,
        on_delete=models.PROTECT,
        related_name="tender_requirements",
    )
    classification = models.ForeignKey(
        ProductClassification,
        on_delete=models.PROTECT,
        related_name="tender_requirements",
        null=True,
        blank=True,
    )
    quantity = models.DecimalField(max_digits=12, decimal_places=2)
    uom = models.CharField(max_length=30, default="Nos")
    product_summary = models.TextField(blank=True)
    delivery_period = models.CharField(max_length=120, blank=True)
    warranty = models.CharField(max_length=120, blank=True)
    delivery_address = models.CharField(max_length=255, blank=True)
    buyer_target_price = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
    )
    standards_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["boq_number", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["tender", "boq_number"],
                name="unique_boq_number_per_tender",
            )
        ]

    def __str__(self):
        return f"{self.tender.tender_number} BOQ {self.boq_number}: {self.required_product_name}"


# =======================================================================
# BOQ Requirement Technical Specification Model
# =======================================================================
class RequirementSpecification(models.Model):
    requirement = models.ForeignKey(
        TenderRequirement,
        on_delete=models.CASCADE,
        related_name="specifications",
    )
    attribute = models.ForeignKey(
        CategoryAttribute,
        on_delete=models.PROTECT,
        related_name="requirement_specs",
    )
    value_text = models.CharField(max_length=255, blank=True)
    value_json = models.JSONField(null=True, blank=True)
    is_mandatory = models.BooleanField(default=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        val = self.value_text if self.value_text else str(self.value_json or "")
        return f"Req #{self.requirement_id} | {self.attribute.name}: {val}"


# =======================================================================
# BOQ Requirement Certificate / Approval Model
# =======================================================================
class RequirementCertificate(models.Model):
    requirement = models.ForeignKey(
        TenderRequirement,
        on_delete=models.CASCADE,
        related_name="certificates",
    )
    approval_requirement = models.ForeignKey(
        ApprovalRequirement,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="requirement_certificates",
    )
    certificate_name = models.CharField(max_length=200)
    is_mandatory = models.BooleanField(default=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"Req #{self.requirement_id} | {self.certificate_name}"


# =======================================================================
# Shortlisted Candidate Product for BOQ Requirement Model
# =======================================================================
class CandidateProduct(models.Model):
    requirement = models.ForeignKey(
        TenderRequirement,
        on_delete=models.CASCADE,
        related_name="candidate_products",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="tender_candidates",
    )
    notes = models.TextField(blank=True)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["added_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["requirement", "product"],
                name="unique_candidate_product_per_requirement",
            )
        ]

    def __str__(self):
        return f"Req #{self.requirement_id} Candidate -> {self.product.sku}"


# =======================================================================
# Final Selected Product & Allocated Quantity for BOQ Requirement Model
# =======================================================================
class TenderProductSelection(models.Model):
    requirement = models.ForeignKey(
        TenderRequirement,
        on_delete=models.CASCADE,
        related_name="selections",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="tender_selections",
    )
    supplier_offer = models.ForeignKey(
        "supplier_offers.SupplierOffer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tender_selections",
    )
    selected_quantity = models.DecimalField(max_digits=12, decimal_places=2)
    compliance_notes = models.TextField(blank=True)
    selected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    selected_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-selected_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["requirement", "product"],
                name="unique_selected_product_per_requirement",
            )
        ]

    def __str__(self):
        return f"Req #{self.requirement_id} Selected -> {self.product.sku} ({self.selected_quantity})"
