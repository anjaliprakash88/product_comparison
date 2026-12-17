from django.db import models
from products.models import Product


# =======================================================================
# Supplier Model (Manufacturer / OEM & Distributor)
# =======================================================================
class Supplier(models.Model):
    class SupplierType(models.TextChoices):
        OEM = "oem", "OEM"
        DISTRIBUTOR = "distributor", "Distributor"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        INACTIVE = "inactive", "Inactive"

    supplier_name = models.CharField(max_length=255)
    supplier_type = models.CharField(
        max_length=30, choices=SupplierType.choices, default=SupplierType.DISTRIBUTOR
    )
    country = models.CharField(max_length=100, blank=True)
    contact_details = models.TextField(blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )

    class Meta:
        ordering = ["supplier_name"]

    def __str__(self):
        return self.supplier_name


# =======================================================================
# Point of Contact Model
# =======================================================================
class PointOfContact(models.Model):
    supplier = models.ForeignKey(
        Supplier, on_delete=models.CASCADE, related_name="contacts"
    )
    name = models.CharField(max_length=150)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=50, blank=True)
    designation = models.CharField(max_length=120, blank=True)
    is_primary = models.BooleanField(default=True)

    class Meta:
        ordering = ["-is_primary", "name"]

    def __str__(self):
        return f"{self.name} ({self.supplier.supplier_name})"


# =======================================================================
# Supplier Product Mapping Model
# =======================================================================
class SupplierProduct(models.Model):
    supplier = models.ForeignKey(
        Supplier, on_delete=models.CASCADE, related_name="supplier_products"
    )
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="supplier_products"
    )
    manufacturer = models.CharField(max_length=255, blank=True)
    model_number = models.CharField(max_length=150, blank=True)
    supplier_product_code = models.CharField(max_length=150, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["supplier", "product", "model_number"],
                name="unique_supplier_product_model",
            )
        ]

    def __str__(self):
        model_part = f" ({self.model_number})" if self.model_number else ""
        return f"{self.supplier.supplier_name} -> {self.product.sku}{model_part}"
