from suppliers.models import PointOfContact, Supplier


# =======================================================================
# Fetch Active Suppliers (Manufacturer / Distributor)
# =======================================================================
def get_active_suppliers(supplier_type=None, country=None):
    qs = Supplier.objects.prefetch_related("contacts").filter(
        status=Supplier.Status.ACTIVE
    )
    if supplier_type:
        qs = qs.filter(supplier_type=supplier_type)
    if country and country.strip():
        qs = qs.filter(country__iexact=country.strip())
    return qs


# =======================================================================
# Fetch Points of Contact
# =======================================================================
def get_points_of_contact(supplier_id=None):
    qs = PointOfContact.objects.select_related("supplier").all()
    if supplier_id:
        qs = qs.filter(supplier_id=supplier_id)
    return qs
