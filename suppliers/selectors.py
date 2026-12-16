from suppliers.models import Supplier


# =======================================================================
# Fetch Active Suppliers
# =======================================================================
def get_active_suppliers():
    return Supplier.objects.filter(status=Supplier.Status.ACTIVE)