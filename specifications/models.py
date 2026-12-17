from django.db import models
from products.models import Product, ProductCategory


# =======================================================================
# Category Technical Attribute Configuration Model
# =======================================================================
class CategoryAttribute(models.Model):
    class DataType(models.TextChoices):
        TEXT        = "text", "Text"
        NUMBER      = "number", "Number"
        DECIMAL     = "decimal", "Decimal"
        BOOLEAN     = "boolean", "Boolean"
        DATE        = "date", "Date"
        DROPDOWN    = "dropdown", "Dropdown"
        MULTISELECT = "multiselect", "Multiselect"
        FILE        = "file", "File"

    category      = models.ForeignKey(
        ProductCategory,
        on_delete=models.CASCADE,
        related_name="category_attributes",
    )
    name          = models.CharField(max_length=150)
    code          = models.CharField(max_length=100)
    data_type     = models.CharField(
        max_length=20,
        choices=DataType.choices,
        default=DataType.TEXT,
    )
    unit          = models.CharField(max_length=50, blank=True)
    options       = models.JSONField(default=list, blank=True)
    is_required   = models.BooleanField(default=False)
    is_active     = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["category", "code"],
                name="unique_attribute_code_per_category",
            )
        ]

    def __str__(self):
        return f"{self.category.code} - {self.name} ({self.code})"


# =======================================================================
# Product Attribute Value Model
# =======================================================================
class ProductAttributeValue(models.Model):
    product    = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="attribute_values",
    )
    attribute  = models.ForeignKey(
        CategoryAttribute,
        on_delete=models.PROTECT,
        related_name="product_values",
    )
    value_text = models.TextField(blank=True)
    value_json = models.JSONField(null=True, blank=True)
    value_file = models.FileField(
        upload_to="product_attributes/",
        null=True,
        blank=True,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["product", "attribute"],
                name="unique_product_category_attribute_value",
            )
        ]

    def __str__(self):
        val = self.value_text if self.value_text else str(self.value_json or "")
        return f"{self.product.sku} | {self.attribute.code}: {val}"