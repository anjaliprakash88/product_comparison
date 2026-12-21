from django.conf import settings
from django.db import models

from products.models import Product


# =======================================================================
# Saved Product Comparison Model
# =======================================================================
class ProductComparison(models.Model):
    title = models.CharField(max_length=200, blank=True)
    requirement = models.ForeignKey(
        "tenders.TenderRequirement",
        on_delete=models.SET_NULL,
        related_name="comparisons",
        null=True,
        blank=True,
    )
    requirement_baseline = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="product_comparisons",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title or f"Comparison #{self.id}"


# =======================================================================
# Comparison Item Model
# =======================================================================
class ComparisonItem(models.Model):
    comparison = models.ForeignKey(
        ProductComparison,
        on_delete=models.CASCADE,
        related_name="items",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="comparison_items",
    )
    position = models.PositiveIntegerField(default=0)
    snapshot = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["comparison", "product"],
                name="unique_product_in_comparison",
            )
        ]

    def __str__(self):
        return f"{self.comparison_id} -> {self.product.sku}"
