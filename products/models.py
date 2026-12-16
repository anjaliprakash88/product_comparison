from django.db import models


# =======================================================================
# Product Category Model
# =======================================================================
class ProductCategory(models.Model):
    name        = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    is_active   = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


# =======================================================================
# Product Model
# =======================================================================
class Product(models.Model):
    class Status(models.TextChoices):
        DRAFT    = "draft", "Draft"
        ACTIVE   = "active", "Active"
        INACTIVE = "inactive", "Inactive"

    category     = models.ForeignKey(ProductCategory, on_delete=models.PROTECT, related_name="products")
    product_name = models.CharField(max_length=255)
    product_code = models.CharField(max_length=100, unique=True)
    description  = models.TextField(blank=True)
    brand        = models.CharField(max_length=150, blank=True)
    is_exclusive = models.BooleanField(default=False)
    status       = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        ordering = ["product_name"]

    def __str__(self):
        return f"{self.product_code} - {self.product_name}"