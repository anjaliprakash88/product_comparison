from decimal import Decimal, InvalidOperation


# =======================================================================
# Decimal Parsing Helper
# =======================================================================
def parse_decimal(value):
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


# =======================================================================
# Min / Max Range Validation Helper
# =======================================================================
def validate_min_max(min_val, max_val):
    if min_val is not None and max_val is not None and min_val > max_val:
        raise ValueError("Minimum value cannot be greater than maximum value.")


# =======================================================================
# Display Value Fallback Helper
# =======================================================================
def display_or_default(value, default="Not Provided"):
    if value is None or value == "":
        return default
    return value