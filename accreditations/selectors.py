from django.db.models import Q
from accreditations.models import SupplierCertification


# =======================================================================
# Fetch Certifications for Supplier Offer
# =======================================================================
def get_certifications_for_supplier_offer(supplier_id, supplier_product_id):
    return SupplierCertification.objects.select_related("accreditation_type").filter(
        Q(supplier_id=supplier_id) | Q(supplier_product_id=supplier_product_id)
    )