from django.db import models
from products.models import Product, ProductCategory


# =======================================================================
# Country Model
# =======================================================================
class Country(models.Model):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=10, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.code})"


# =======================================================================
# Approval Authority Model
# =======================================================================
class ApprovalAuthority(models.Model):
    country     = models.ForeignKey(
        Country,
        on_delete=models.CASCADE,
        related_name="approval_authorities",
    )
    name        = models.CharField(max_length=200)
    code        = models.CharField(max_length=50)
    description = models.TextField(blank=True)
    is_active   = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["country", "code"],
                name="unique_authority_code_per_country",
            )
        ]

    def __str__(self):
        return f"{self.code} - {self.name} ({self.country.code})"


# =======================================================================
# Category & Country Approval Requirement Model
# =======================================================================
class ApprovalRequirement(models.Model):
    category      = models.ForeignKey(
        ProductCategory,
        on_delete=models.CASCADE,
        related_name="approval_requirements",
    )
    country       = models.ForeignKey(
        Country,
        on_delete=models.CASCADE,
        related_name="approval_requirements",
    )
    authority     = models.ForeignKey(
        ApprovalAuthority,
        on_delete=models.PROTECT,
        related_name="approval_requirements",
    )
    name          = models.CharField(max_length=200)
    approval_code = models.CharField(max_length=50)
    description   = models.TextField(blank=True)
    is_mandatory  = models.BooleanField(default=False)
    is_active     = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} [{self.category.code} / {self.country.code}]"


# =======================================================================
# Product Certificate & Approval Document Model
# =======================================================================
class ProductCertificate(models.Model):
    product             = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="certificates",
    )
    approval_requirement = models.ForeignKey(
        ApprovalRequirement,
        on_delete=models.PROTECT,
        related_name="certificates",
        null=True,
        blank=True,
    )
    certificate_name    = models.CharField(max_length=200)
    certificate_number  = models.CharField(max_length=150)
    issued_by           = models.CharField(max_length=200, blank=True)
    issue_date          = models.DateField(null=True, blank=True)
    expiry_date         = models.DateField(null=True, blank=True)
    document            = models.FileField(
        upload_to="certificates/",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return f"{self.certificate_name} ({self.certificate_number}) - {self.product.sku}"