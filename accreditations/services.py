from django.utils import timezone


# =======================================================================
# Summarize Product Certificates & Validity Status
# =======================================================================
def summarize_product_certificates(product):
    today = timezone.now().date()
    certs = list(product.certificates.all())
    if not certs:
        return "Not Provided"

    entries = []
    for cert in certs:
        if cert.expiry_date and cert.expiry_date < today:
            entries.append(f"{cert.certificate_name}: Expired")
        else:
            entries.append(f"{cert.certificate_name} ({cert.certificate_number})")
    return ", ".join(entries)
