from django.utils import timezone
from supplier_offers.models import SupplierOffer


# =======================================================================
# Check Offer Usability / Expiry Status
# =======================================================================
def is_offer_usable(offer: SupplierOffer) -> bool:
    if offer.offer_status != SupplierOffer.OfferStatus.ACTIVE:
        return False
    today = timezone.now().date()
    if offer.valid_until and offer.valid_until < today:
        return False
    return True