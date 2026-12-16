from django.db import models
from suppliers.models import SupplierProduct


# =======================================================================
# Supplier Offer Model
# =======================================================================
class SupplierOffer(models.Model):
    class StockAvailability(models.TextChoices):
        IN_STOCK = "in_stock", "In Stock"
        LIMITED = "limited", "Limited"
        OUT_OF_STOCK = "out_of_stock", "Out of Stock"
        UNKNOWN = "unknown", "Unknown"

    class OfferStatus(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        ACTIVE = "active", "Active"
        EXPIRED = "expired", "Expired"
        WITHDRAWN = "withdrawn", "Withdrawn"

    supplier_product       = models.ForeignKey(SupplierProduct, on_delete=models.CASCADE, related_name="offers")
    unit_price             = models.DecimalField(max_digits=14, decimal_places=2)
    currency               = models.CharField(max_length=10, default="USD")
    unit_of_measure        = models.CharField(max_length=50, default="each")
    minimum_order_quantity = models.PositiveIntegerField(default=1)
    delivery_days          = models.PositiveIntegerField(null=True, blank=True)
    warranty_period        = models.CharField(max_length=100, blank=True)
    stock_availability     = models.CharField(max_length=20,choices=StockAvailability.choices,default=StockAvailability.UNKNOWN)
    valid_until            = models.DateField(null=True, blank=True)
    offer_status           = models.CharField(max_length=20, choices=OfferStatus.choices, default=OfferStatus.ACTIVE)

    class Meta:
        ordering = ["unit_price"]

    def __str__(self):
        return (
            f"Offer #{self.id} - {self.supplier_product.supplier.supplier_name}: "
            f"{self.currency} {self.unit_price} / {self.unit_of_measure}"
        )    