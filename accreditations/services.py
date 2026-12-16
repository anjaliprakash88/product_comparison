from django.utils import timezone
from accreditations.selectors import get_certifications_for_supplier_offer


# =======================================================================
# Summarize Offer Accreditation Status
# =======================================================================
def summarize_offer_accreditation(offer):
    today = timezone.now().date()
    certs = list(
        get_certifications_for_supplier_offer(
            supplier_id=offer.supplier_product.supplier_id,
            supplier_product_id=offer.supplier_product_id,
        )
    )
    if not certs:
        return "Not Provided"

    entries = []
    for cert in certs:
        if cert.expiry_date and cert.expiry_date < today:
            entries.append(f"{cert.accreditation_type.name}: Expired")
        else:
            entries.append(
                f"{cert.accreditation_type.name}: {cert.get_status_display()}"
            )
    return ", ".join(entries)