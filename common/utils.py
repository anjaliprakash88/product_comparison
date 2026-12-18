from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

USD_TO_AED_RATE = Decimal("3.6725")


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


# =======================================================================
# Currency Conversion & Formatting Helpers (USD <-> AED)
# =======================================================================
def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def convert_price(amount: Decimal, from_currency: str, to_currency: str) -> Decimal:
    src = (from_currency or "USD").upper()
    dst = (to_currency or "AED").upper()
    if src == dst:
        return quantize_money(amount)

    if src == "USD" and dst == "AED":
        return quantize_money(amount * USD_TO_AED_RATE)
    if src == "AED" and dst == "USD":
        return quantize_money(amount / USD_TO_AED_RATE)

    raise ValueError(f"Unsupported currency conversion: {src} -> {dst}")


def format_price_with_aed(amount: Decimal | None, currency: str = "USD") -> str:
    if amount is None:
        return "Not Provided"
    curr = (currency or "USD").upper()
    if curr == "USD":
        aed = convert_price(amount, "USD", "AED")
        return f"USD {quantize_money(amount)} (AED {aed})"
    if curr == "AED":
        usd = convert_price(amount, "AED", "USD")
        return f"AED {quantize_money(amount)} (USD {usd})"
    return f"{curr} {quantize_money(amount)}"


def format_min_max_range(values: list[Decimal], currency: str = "USD") -> dict:
    if not values:
        return {"min": None, "max": None, "currency": (currency or "USD").upper(), "display": "Not Provided"}

    min_val = min(values)
    max_val = max(values)
    curr = (currency or "USD").upper()

    if curr == "USD":
        min_aed = convert_price(min_val, "USD", "AED")
        max_aed = convert_price(max_val, "USD", "AED")
        display = (
            f"USD {quantize_money(min_val)} – {quantize_money(max_val)} "
            f"(AED {min_aed} – {max_aed})"
        )
    elif curr == "AED":
        min_usd = convert_price(min_val, "AED", "USD")
        max_usd = convert_price(max_val, "AED", "USD")
        display = (
            f"AED {quantize_money(min_val)} – {quantize_money(max_val)} "
            f"(USD {min_usd} – {max_usd})"
        )
    else:
        display = f"{curr} {quantize_money(min_val)} – {quantize_money(max_val)}"

    return {
        "min": str(quantize_money(min_val)),
        "max": str(quantize_money(max_val)),
        "currency": curr,
        "display": display,
    }