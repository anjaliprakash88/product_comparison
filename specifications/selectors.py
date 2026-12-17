from specifications.models import CategoryAttribute, ProductAttributeValue


# =======================================================================
# Fetch Active Technical Attributes for Category
# =======================================================================
def get_filterable_attributes_for_category(category_id):
    return CategoryAttribute.objects.filter(
        category_id=category_id,
        is_active=True,
    ).order_by("display_order", "name")


# =======================================================================
# Fetch Product Specification Values
# =======================================================================
def get_specifications_for_product(product_id):
    return ProductAttributeValue.objects.select_related("attribute").filter(
        product_id=product_id
    )
