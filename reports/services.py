from io import BytesIO
from openpyxl import Workbook


# =======================================================================
# PDF Text Escaping Helper
# =======================================================================
def _escape_pdf_text(text: str) -> str:
    return (
        str(text)
        .replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


# =======================================================================
# Extract Ordered Criteria Keys from Comparison Items
# =======================================================================
def _extract_snapshot_criteria(items) -> list[str]:
    criteria = []
    for item in items:
        for key in (item.snapshot or {}).keys():
            if key not in criteria:
                criteria.append(key)
    return criteria


# =======================================================================
# Generate Comparison Excel Report (.xlsx)
# =======================================================================
def generate_comparison_excel(comparison):
    wb = Workbook()
    ws = wb.active
    ws.title = "Comparison"

    items = list(comparison.items.all())
    baseline = comparison.requirement_baseline or {}
    baseline_values = baseline.get("criterion_values") or {}
    has_baseline = bool(baseline)

    headers = ["Criterion"]
    if has_baseline:
        boq_label = baseline.get("boq_number") or "Baseline"
        headers.append(f"BOQ Required ({boq_label})")
    headers.extend(
        f"{item.product.sku} - {item.product.name}" for item in items
    )
    ws.append(headers)

    criteria = _extract_snapshot_criteria(items)

    for criterion in criteria:
        row = [criterion]
        if has_baseline:
            row.append(baseline_values.get(criterion, "-"))
        row.extend(
            (item.snapshot or {}).get(criterion, "Not Provided")
            for item in items
        )
        ws.append(row)

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer


# =======================================================================
# Generate Comparison PDF Report (.pdf)
# =======================================================================
def generate_comparison_pdf(comparison) -> bytes:
    items = list(comparison.items.all())
    product_labels = [f"{item.product.sku}" for item in items]
    criteria = _extract_snapshot_criteria(items)
    baseline = comparison.requirement_baseline or {}
    baseline_values = baseline.get("criterion_values") or {}

    lines = [
        f"Comparison Report: {comparison.title or f'Comparison #{comparison.id}'}",
    ]
    if baseline:
        lines.append(
            f"Tender: {baseline.get('tender_number', '')} | "
            f"BOQ {baseline.get('boq_number', '')}: {baseline.get('required_product_name', '')}"
        )
    lines.extend(
        [
            "Products: " + " | ".join(product_labels),
            "-" * 70,
        ]
    )

    for criterion in criteria:
        vals = []
        if baseline and criterion in baseline_values:
            vals.append(f"Required: {baseline_values[criterion]}")
        vals.extend(
            f"{label}: {(item.snapshot or {}).get(criterion, 'Not Provided')}"
            for label, item in zip(product_labels, items)
        )
        lines.append(f"{criterion}: " + " ; ".join(vals))

    stream_parts = ["BT", "/F1 10 Tf", "50 750 Td", "14 TL"]
    for idx, line in enumerate(lines[:48]):
        safe = _escape_pdf_text(line[:110])
        if idx == 0:
            stream_parts.append(f"({safe}) Tj")
        else:
            stream_parts.append(f"T* ({safe}) Tj")
    stream_parts.append("ET")
    content_stream = "\n".join(stream_parts).encode("latin-1", errors="replace")

    obj1 = b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    obj2 = b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
    obj3 = (
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
    )
    obj4 = (
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    obj5 = (
        f"5 0 obj\n<< /Length {len(content_stream)} >>\nstream\n".encode("ascii")
        + content_stream
        + b"\nendstream\nendobj\n"
    )

    header = b"%PDF-1.4\n"
    body = obj1 + obj2 + obj3 + obj4 + obj5
    xref_offset = len(header) + len(body)

    offsets = [len(header)]
    for obj in (obj1, obj2, obj3, obj4, obj5):
        offsets.append(offsets[-1] + len(obj))

    xref_lines = [b"xref\n0 6\n", b"0000000000 65535 f \n"]
    for off in offsets[:5]:
        xref_lines.append(f"{off:010d} 00000 n \n".encode("ascii"))

    trailer = (
        b"".join(xref_lines)
        + f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return header + body + trailer
