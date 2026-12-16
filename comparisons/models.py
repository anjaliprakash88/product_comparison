from django.conf import settings
from django.db import models
from products.models import Product
from supplier_offers.models import SupplierOffer


# =======================================================================
# Product Comparison Model
# =======================================================================
class ProductComparison(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SAVED = "saved", "Saved"
        ARCHIVED = "archived", "Archived"

    comparison_name = models.CharField(max_length=255)
    product         = models.ForeignKey(Product,on_delete=models.SET_NULL,null=True,blank=True,related_name="comparisons")
    created_by      = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="product_comparisons")
    status          = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    created_at      = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.comparison_name} ({self.get_status_display()})"    


# =======================================================================
# Comparison Item / Offer Snapshot Model
# =======================================================================
class ComparisonItem(models.Model):
    comparison     = models.ForeignKey(ProductComparison, on_delete=models.CASCADE, related_name="items")
    supplier_offer = models.ForeignKey(SupplierOffer, on_delete=models.PROTECT, related_name="comparison_items")
    position       = models.PositiveIntegerField(default=0)
    offer_snapshot = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["comparison", "supplier_offer"],
                name="unique_comparison_supplier_offer",
            )
        ]

    def __str__(self):
        return f"{self.comparison.comparison_name} - Pos {self.position} (Offer #{self.supplier_offer_id})"