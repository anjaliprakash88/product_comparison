from django.db import models
from products.models import Product, ProductCategory
from suppliers.models import Supplier, SupplierProduct


# =======================================================================
# Accreditation Type Model
# =======================================================================
class AccreditationType(models.Model):
    name        = models.CharField(max_length=120, unique=True)
    description = models.TextField(blank=True)

    def __str__(self):
        return self.name


# =======================================================================
# Product / Category Accreditation Requirement Model
# =======================================================================
class ProductAccreditationRequirement(models.Model):
    product            = models.ForeignKey(Product,on_delete=models.CASCADE,null=True,blank=True,related_name="accreditation_requirements")
    category           = models.ForeignKey(ProductCategory,on_delete=models.CASCADE,null=True,blank=True,related_name="accreditation_requirements")
    accreditation_type = models.ForeignKey(AccreditationType, on_delete=models.CASCADE, related_name="requirements")
    is_mandatory       = models.BooleanField(default=False)

    def __str__(self):
        scope = (
            self.product.product_code
            if self.product
            else (self.category.name if self.category else "General")
        )
        req_type = "Mandatory" if self.is_mandatory else "Optional"
        return f"{self.accreditation_type.name} [{scope}] - {req_type}"

# =======================================================================
# Supplier Certification / Safety Document Model
# =======================================================================
class SupplierCertification(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        VERIFIED = "verified", "Verified"
        REJECTED = "rejected", "Rejected"
        EXPIRED = "expired", "Expired"

    supplier           = models.ForeignKey(Supplier,on_delete=models.CASCADE,null=True,blank=True,related_name="certifications")
    supplier_product   = models.ForeignKey(SupplierProduct, on_delete=models.CASCADE, null=True, blank=True, related_name="certifications")
    accreditation_type = models.ForeignKey(AccreditationType, on_delete=models.CASCADE, related_name="certifications")
    certificate_number = models.CharField(max_length=150, blank=True)
    issue_date         = models.DateField(null=True, blank=True)
    expiry_date        = models.DateField(null=True, blank=True)
    document           = models.FileField(upload_to="certifications/", null=True, blank=True)
    status             = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)

    def __str__(self):
        owner = (
            self.supplier.supplier_name
            if self.supplier
            else (
                str(self.supplier_product)
                if self.supplier_product
                else "Unassigned"
            )
        )
        cert_no = f" #{self.certificate_number}" if self.certificate_number else ""
        return f"{self.accreditation_type.name}{cert_no} ({owner}) - {self.get_status_display()}"