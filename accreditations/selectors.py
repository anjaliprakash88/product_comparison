from accreditations.models import (
    ApprovalAuthority,
    ApprovalRequirement,
    Country,
    ProductCertificate,
)


# =======================================================================
# Fetch Countries
# =======================================================================
def get_countries():
    return Country.objects.all()


# =======================================================================
# Fetch Active Approval Authorities
# =======================================================================
def get_approval_authorities(country_id=None):
    qs = ApprovalAuthority.objects.select_related("country").filter(is_active=True)
    if country_id:
        qs = qs.filter(country_id=country_id)
    return qs


# =======================================================================
# Fetch Active Approval Requirements
# =======================================================================
def get_approval_requirements(category_id=None, country_id=None):
    qs = ApprovalRequirement.objects.select_related(
        "category", "country", "authority"
    ).filter(is_active=True)
    if category_id:
        qs = qs.filter(category_id=category_id)
    if country_id:
        qs = qs.filter(country_id=country_id)
    return qs


# =======================================================================
# Fetch Certificates for Product
# =======================================================================
def get_certificates_for_product(product_id=None):
    qs = ProductCertificate.objects.select_related(
        "product", "approval_requirement", "approval_requirement__authority"
    ).all()
    if product_id:
        qs = qs.filter(product_id=product_id)
    return qs
