from datetime import datetime
from django.core.exceptions import ValidationError
from common.utils import parse_decimal
from specifications.models import SpecificationAttribute


# =======================================================================
# Validate Specification Attribute Value
# =======================================================================
def validate_attribute_value(attribute: SpecificationAttribute, raw_value):
    if raw_value is None or str(raw_value).strip() == "":
        if attribute.is_required:
            raise ValidationError(f"{attribute.attribute_name} is required.")
        return ""

    val_str = str(raw_value).strip()
    if attribute.data_type == SpecificationAttribute.DataType.NUMBER:
        if parse_decimal(val_str) is None:
            raise ValidationError(
                f"{attribute.attribute_name} must be a valid number."
            )
    elif attribute.data_type == SpecificationAttribute.DataType.BOOLEAN:
        if val_str.lower() not in {"true", "false", "1", "0", "yes", "no"}:
            raise ValidationError(
                f"{attribute.attribute_name} must be a boolean value."
            )
    elif attribute.data_type == SpecificationAttribute.DataType.DATE:
        try:
            datetime.strptime(val_str, "%Y-%m-%d")
        except ValueError as exc:
            raise ValidationError(
                f"{attribute.attribute_name} must be in YYYY-MM-DD format."
            ) from exc

    return val_str