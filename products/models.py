from django.db import models


# =======================================================================
# Product Category Model
# =======================================================================
class ProductCategory(models.Model):
    name        = models.CharField(max_length=100, unique=True)
    code        = models.CharField(max_length=30, unique=True)
    description = models.TextField(blank=True)
    is_active   = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.code} - {self.name}"


# =======================================================================
# Product Classification / Grouping Model
# =======================================================================
class ProductClassification(models.Model):
    name        = models.CharField(max_length=100, unique=True)
    code        = models.CharField(max_length=30, unique=True)
    description = models.TextField(blank=True)
    is_active   = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


# =======================================================================
# Brand Model
# =======================================================================
class Brand(models.Model):
    name        = models.CharField(max_length=150, unique=True)
    country     = models.CharField(max_length=100, blank=True)
    description = models.TextField(blank=True)
    is_active   = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


# =======================================================================
# Product Master Model
# =======================================================================
class Product(models.Model):
    class Status(models.TextChoices):
        DRAFT    = "draft", "Draft"
        ACTIVE   = "active", "Active"
        INACTIVE = "inactive", "Inactive"

    category          = models.ForeignKey(ProductCategory, on_delete=models.PROTECT, related_name="products")
    classification    = models.ForeignKey(ProductClassification, on_delete=models.PROTECT, null=True, blank=True, related_name="products")
    brand             = models.ForeignKey(Brand, on_delete=models.SET_NULL, null=True, blank=True, related_name="products")
    manufacturer      = models.ForeignKey("suppliers.Supplier", on_delete=models.SET_NULL, null=True, blank=True, related_name="manufactured_products")
    distributor       = models.ForeignKey("suppliers.Supplier", on_delete=models.SET_NULL, null=True, blank=True, related_name="distributed_products")
    point_of_contact  = models.ForeignKey("suppliers.PointOfContact", on_delete=models.SET_NULL, null=True, blank=True, related_name="products")
    name              = models.CharField(max_length=255)
    sku               = models.CharField(max_length=100, unique=True)
    country_of_origin = models.CharField(max_length=100, blank=True)
    description       = models.TextField(blank=True)
    unit_price        = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    currency          = models.CharField(max_length=10, default="USD")
    delivery_days     = models.PositiveIntegerField(null=True, blank=True)
    warranty_period   = models.CharField(max_length=100, blank=True)
    is_exclusive      = models.BooleanField(default=False)
    status            = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        ordering = ["sku"]

    def __str__(self):
        return f"{self.sku} - {self.name}"


# =======================================================================
# Product General Document Model (Datasheet / Drawing / Brochure / SDS)
# =======================================================================
class ProductDocument(models.Model):
    class DocumentType(models.TextChoices):
        DATASHEET = "datasheet", "Technical Datasheet"
        DRAWING   = "drawing", "Technical Drawing"
        BROCHURE  = "brochure", "Catalog / Brochure"
        MANUAL    = "manual", "User / Installation Manual"
        SDS       = "sds", "Safety Data Sheet (SDS)"
        OTHER     = "other", "Other Document"

    product       = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="documents")
    title         = models.CharField(max_length=200)
    document_type = models.CharField(
        max_length=30,
        choices=DocumentType.choices,
        default=DocumentType.DATASHEET,
    )
    file          = models.FileField(upload_to="product_documents/")
    uploaded_at   = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-uploaded_at", "-id"]

    def __str__(self):
        return f"{self.product.sku} - {self.title} ({self.get_document_type_display()})"