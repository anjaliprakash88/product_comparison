from django.db import models
from products.models import Product, ProductCategory


# =======================================================================
# Specification Attribute Model
# =======================================================================
class SpecificationAttribute(models.Model):
    class DataType(models.TextChoices):
        TEXT = "text", "Text"
        NUMBER = "number", "Number"
        BOOLEAN = "boolean", "Boolean"
        DATE = "date", "Date"
        CHOICE = "choice", "Controlled Choice"

    category       = models.ForeignKey(ProductCategory,on_delete=models.CASCADE,related_name="specification_attributes",)
    attribute_name = models.CharField(max_length=150)
    data_type      = models.CharField(max_length=20, choices=DataType.choices)
    unit           = models.CharField(max_length=50, blank=True)
    is_filterable  = models.BooleanField(default=True)
    is_required    = models.BooleanField(default=False)

    class Meta:
        unique_together = ("category", "attribute_name")
        ordering = ["attribute_name"]

    def __str__(self):
        return f"{self.category.name}: {self.attribute_name}"


# =======================================================================
# Product Specification Value Model
# =======================================================================
class ProductSpecification(models.Model):
    product         = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="specifications")
    attribute       = models.ForeignKey(SpecificationAttribute,on_delete=models.PROTECT,related_name="product_values")
    attribute_value = models.CharField(max_length=255)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["product", "attribute"],
                name="unique_product_specification_attribute",
            )
        ]

    def __str__(self):
        unit_str = f" {self.attribute.unit}" if self.attribute.unit else ""
        return f"{self.product.product_code} - {self.attribute.attribute_name}: {self.attribute_value}{unit_str}"