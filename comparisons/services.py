from django.core.exceptions import ValidationError
from django.db import transaction

from accreditations.services import summarize_offer_accreditation
from common.utils import display_or_default
from comparisons.models import ComparisonItem, ProductComparison
from supplier_offers.models import SupplierOffer
from supplier_offers.services import is_offer_usable


# =======================================================================
# Comparison Cell Formatting Helper
# =======================================================================
def _format_comparison_cell(value, *, is_not_applicable=False):
    if is_not_applicable:
        return "Not Applicable"
    return display_or_default(value, default="Not Provided")


# =======================================================================
# Unit Price Formatting Helper
# =======================================================================
def _format_unit_price(offer: SupplierOffer):
    uom = offer.unit_of_measure or "unit"
    return f"{offer.currency} {offer.unit_price} ({uom})"


# =======================================================================
# Validate Offers for Comparison
# =======================================================================
def validate_offers_for_comparison(offer_ids):
    unique_ids = list(dict.fromkeys(offer_ids or []))
    if len(unique_ids) < 2:
        raise ValidationError("Select at least two offers for comparison.")

    offers = list(
        SupplierOffer.objects.select_related(
            "supplier_product",
            "supplier_product__supplier",
            "supplier_product__product",
            "supplier_product__product__category",
        )
        .prefetch_related(
            "supplier_product__product__specifications__attribute",
            "supplier_product__product__category__specification_attributes",
        )
        .filter(id__in=unique_ids)
    )

    if len(offers) != len(unique_ids):
        raise ValidationError("One or more selected offers do not exist.")

    offer_map = {offer.id: offer for offer in offers}
    ordered_offers = [offer_map[oid] for oid in unique_ids]

    for offer in ordered_offers:
        if not is_offer_usable(offer):
            raise ValidationError(f"Offer {offer.id} is not active or has expired.")

    categories = {o.supplier_product.product.category_id for o in ordered_offers}
    if len(categories) > 1:
        raise ValidationError("Selected offers must belong to the same product category.")

    return ordered_offers


# =======================================================================
# Build Side-by-Side Comparison Matrix
# =======================================================================
def build_comparison_matrix(offers):
    columns = []
    spec_names = []
    offer_spec_maps = {}
    offer_category_attr_sets = {}

    for offer in offers:
        sp = offer.supplier_product
        supplier = sp.supplier
        product = sp.product

        category_attr_names = {
            attr.attribute_name
            for attr in product.category.specification_attributes.all()
        }
        offer_category_attr_sets[offer.id] = category_attr_names

        spec_map = {}
        for ps in product.specifications.all():
            attr_name = ps.attribute.attribute_name
            unit_suffix = f" {ps.attribute.unit}" if ps.attribute.unit else ""
            spec_map[attr_name] = f"{ps.attribute_value}{unit_suffix}"
            if attr_name not in spec_names:
                spec_names.append(attr_name)

        offer_spec_maps[offer.id] = spec_map
        columns.append(
            {
                "offer_id": offer.id,
                "supplier_name": _format_comparison_cell(supplier.supplier_name),
                "oem_brand": _format_comparison_cell(sp.manufacturer or product.brand),
                "model_number": _format_comparison_cell(
                    sp.model_number or sp.supplier_product_code
                ),
                "accreditation": summarize_offer_accreditation(offer),
                "unit_price": _format_unit_price(offer),
                "delivery": (
                    f"{offer.delivery_days} days"
                    if offer.delivery_days is not None
                    else "Not Provided"
                ),
                "warranty": _format_comparison_cell(offer.warranty_period),
                "availability": _format_comparison_cell(
                    offer.get_stock_availability_display()
                ),
            }
        )

    rows = [
        {
            "criterion": "OEM / Brand",
            "values": {col["offer_id"]: col["oem_brand"] for col in columns},
        },
        {
            "criterion": "Model / Part number",
            "values": {col["offer_id"]: col["model_number"] for col in columns},
        },
    ]

    for spec_name in spec_names:
        row_values = {}
        for col in columns:
            oid = col["offer_id"]
            if spec_name in offer_spec_maps[oid]:
                row_values[oid] = offer_spec_maps[oid][spec_name]
            elif spec_name not in offer_category_attr_sets[oid]:
                row_values[oid] = _format_comparison_cell(None, is_not_applicable=True)
            else:
                row_values[oid] = _format_comparison_cell(None)
        rows.append({"criterion": spec_name, "values": row_values})

    rows.extend(
        [
            {
                "criterion": "Accreditation",
                "values": {col["offer_id"]: col["accreditation"] for col in columns},
            },
            {
                "criterion": "Unit price",
                "values": {col["offer_id"]: col["unit_price"] for col in columns},
            },
            {
                "criterion": "Delivery",
                "values": {col["offer_id"]: col["delivery"] for col in columns},
            },
            {
                "criterion": "Warranty",
                "values": {col["offer_id"]: col["warranty"] for col in columns},
            },
            {
                "criterion": "Availability",
                "values": {col["offer_id"]: col["availability"] for col in columns},
            },
        ]
    )

    return {"offers": columns, "rows": rows}


# =======================================================================
# Save Comparison Snapshot (Atomic)
# =======================================================================
@transaction.atomic
def save_comparison_snapshot(*, user, comparison_name, offer_ids, product_id=None):
    offers = validate_offers_for_comparison(offer_ids)
    matrix = build_comparison_matrix(offers)

    comparison = ProductComparison.objects.create(
        comparison_name=comparison_name,
        product_id=product_id or offers[0].supplier_product.product_id,
        created_by=user,
        status=ProductComparison.Status.SAVED,
    )

    items = [
        ComparisonItem(
            comparison=comparison,
            supplier_offer=offer,
            position=index,
            offer_snapshot={
                col["criterion"]: col["values"][offer.id] for col in matrix["rows"]
            },
        )
        for index, offer in enumerate(offers, start=1)
    ]
    ComparisonItem.objects.bulk_create(items)
    return comparison, matrix