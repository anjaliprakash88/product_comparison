"use client";

import { FormEvent, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  LayoutList,
  Paperclip,
  Table,
} from "lucide-react";
import {
  ApiError,
  downloadComparisonReport,
  getProductDocumentDownloadUrl,
  saveComparison,
} from "@/lib/api";
import {
  USD_TO_AED_RATE,
  computePriceSpread,
  formatAmount,
  type CurrencyDisplayMode,
} from "@/lib/currency";
import type { ComparisonMatrix, ComparisonProductColumn, SaveComparisonResponse } from "@/types/api";

interface ComparisonPanelProps {
  matrix: ComparisonMatrix | null;
  productIds: number[];
  requirementId?: number | null;
  loading: boolean;
  error: string | null;
  activeSavedId: number | null;
  onSaved: (res: SaveComparisonResponse) => void;
  onGoToProducts: () => void;
  onBackToTender?: () => void;
  onAuthExpired: () => void;
}

export function ComparisonPanel({
  matrix,
  productIds,
  requirementId = null,
  loading,
  error,
  activeSavedId,
  onSaved,
  onGoToProducts,
  onBackToTender,
  onAuthExpired,
}: ComparisonPanelProps) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<SaveComparisonResponse | null>(
    null
  );
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  // On mobile (<md), allow toggling between vertical criterion cards and horizontal table
  const [mobileMode, setMobileMode] = useState<"cards" | "table">("cards");
  const [currencyMode, setCurrencyMode] =
    useState<CurrencyDisplayMode>("BOTH");

  const exportableId = savedResult?.comparison_id ?? activeSavedId;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || (productIds.length < 2 && !requirementId)) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveComparison({
        title: title.trim(),
        product_ids:
          productIds.length >= 2
            ? productIds
            : matrix?.products.map((p) => p.product_id),
        requirement_id: requirementId ?? matrix?.requirement_baseline?.id ?? null,
      });
      setSavedResult(res);
      setTitle("");
      onSaved(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setSaveError(
        err instanceof Error ? err.message : "Failed to save comparison."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleExport(format: "excel" | "pdf") {
    if (!exportableId) return;
    setExporting(format);
    setExportError(null);
    try {
      await downloadComparisonReport(exportableId, format);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setExportError(
        err instanceof Error ? err.message : "Failed to export report."
      );
    } finally {
      setExporting(null);
    }
  }

  const header = (
    <div>
      <p className="eyebrow">Product Comparison</p>
      <h1 className="page-title mt-1.5 sm:mt-2">Comparison</h1>
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {header}
        <div className="card p-12 sm:p-16 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">
            Comparing products and validating compliance…
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {header}
        <div className="card border-burgundy/30 p-5 sm:p-8">
          <div className="flex items-start gap-3 text-burgundy">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="section-title !text-burgundy">
                Unable to compare the selected products
              </p>
              <p className="mt-1 text-sm">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToProducts}
            className="btn-outline mt-6 w-full sm:w-auto"
          >
            Back to products
          </button>
        </div>
      </div>
    );
  }

  if (!matrix || matrix.products.length === 0) {
    return (
      <div className="space-y-6 sm:space-y-8">
        {header}
        <div className="card px-5 py-14 sm:px-8 sm:py-20 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No comparison yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            Select at least two products from the same category to compare
            their specifications, certificates and suppliers side by side.
          </p>
          <button
            type="button"
            onClick={onGoToProducts}
            className="btn-primary mt-8 w-full sm:w-auto"
          >
            Browse products
          </button>
        </div>
      </div>
    );
  }

  const { validation } = matrix;
  const baseline = matrix.requirement_baseline;

  const priceStats = computePriceSpread(
    matrix.products.map((col) => ({
      amount: col.unit_price_usd ?? null,
      currency: "USD",
    }))
  );

  function formatColumnPrice(col: ComparisonProductColumn): string {
    if (!col.unit_price_usd || !col.unit_price_aed) return col.unit_price;
    const usd = formatAmount(Number(col.unit_price_usd));
    const aed = formatAmount(Number(col.unit_price_aed));
    if (currencyMode === "USD") return `USD ${usd}`;
    if (currencyMode === "AED") return `AED ${aed}`;
    return `USD ${usd} (AED ${aed})`;
  }

  function renderCellValue(
    criterion: string,
    col: ComparisonProductColumn,
    rawValue: string
  ): string {
    if (criterion === "Unit Price") {
      return formatColumnPrice(col);
    }
    return rawValue;
  }

  function cellTone(criterion: string, value: string) {
    const isMuted = value === "Not Provided" || value === "Not Applicable";
    const isStatus = criterion === "Validation Status";
    if (isStatus) {
      return value === "Compliant"
        ? "text-forest font-medium"
        : "text-burgundy font-medium";
    }
    return isMuted ? "text-muted italic" : "text-ink-soft";
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header + Actions */}
      <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">
            {validation?.category_name ?? "Product"} · {matrix.products.length}{" "}
            products · {matrix.rows.length} criteria
          </p>
          <h1 className="page-title mt-1.5 sm:mt-2">Comparison</h1>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Currency Switcher */}
          <div className="inline-flex rounded-sm border border-line bg-paper p-0.5 self-start sm:self-auto">
            {(
              [
                ["BOTH", "USD + AED"],
                ["USD", "USD"],
                ["AED", "AED"],
              ] as [CurrencyDisplayMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCurrencyMode(mode)}
                className={`cursor-pointer rounded-sm px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                  currencyMode === mode
                    ? "bg-navy text-ivory"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {exportableId ? (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-forest">
              <CheckCircle2 className="h-4 w-4" />
              Saved as #{exportableId}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("excel")}
                className="btn-outline flex-1 sm:flex-initial"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {exporting === "excel" ? "Exporting…" : "Excel"}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("pdf")}
                className="btn-primary flex-1 sm:flex-initial"
              >
                <FileText className="h-3.5 w-3.5" />
                {exporting === "pdf" ? "Exporting…" : "PDF"}
              </button>
            </div>
          </div>
          ) : (
            (productIds.length >= 2 || matrix.products.length >= 2) && (
              <form
                onSubmit={handleSave}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    baseline
                      ? `${baseline.tender_number} — BOQ ${baseline.boq_number}`
                      : "Comparison title"
                  }
                  className="input sm:!w-64"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary w-full sm:w-auto"
                >
                  {saving ? "Saving…" : "Save comparison"}
                </button>
              </form>
            )
          )}
        </div>
      </div>

      {/* Tender BOQ Requirement Baseline Context Banner */}
      {baseline && (
        <div className="card border-gold/40 bg-gold-soft/40 p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow !text-gold-dark">
                Tender BOQ Baseline
              </span>
              <span className="font-mono text-xs font-semibold text-ink">
                {baseline.tender_number}
              </span>
              <span className="tag">BOQ {baseline.boq_number}</span>
              <span className="tag">
                Qty: {baseline.quantity} {baseline.uom}
              </span>
              {baseline.buyer_target_price && (
                <span className="tag">
                  Target: {baseline.currency} {baseline.buyer_target_price}
                </span>
              )}
            </div>
            <p className="font-serif text-base sm:text-lg text-ink">
              {baseline.required_product_name}
            </p>
            {(baseline.delivery_period ||
              baseline.warranty ||
              baseline.standards_notes) && (
              <p className="text-xs text-ink-soft">
                {[
                  baseline.delivery_period
                    ? `Delivery: ${baseline.delivery_period}`
                    : null,
                  baseline.warranty ? `Warranty: ${baseline.warranty}` : null,
                  baseline.standards_notes
                    ? `Standards: ${baseline.standards_notes}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          {onBackToTender && (
            <button
              type="button"
              onClick={onBackToTender}
              className="btn-outline shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Tender BOQ
            </button>
          )}
        </div>
      )}

      {/* Unit Price Range & Max - Min Difference Summary (USD <-> AED) */}
      {priceStats && (
        <div className="card grid grid-cols-1 divide-y divide-line bg-parchment/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5 sm:px-5">
            <p className="eyebrow">Minimum unit price</p>
            <p className="mt-1 text-sm font-semibold text-forest">
              USD {formatAmount(priceStats.minUsd)}
            </p>
            <p className="text-xs text-ink-soft">
              AED {formatAmount(priceStats.minAed)}
            </p>
          </div>
          <div className="px-4 py-3.5 sm:px-5">
            <p className="eyebrow">Maximum unit price</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              USD {formatAmount(priceStats.maxUsd)}
            </p>
            <p className="text-xs text-ink-soft">
              AED {formatAmount(priceStats.maxAed)}
            </p>
          </div>
          <div className="px-4 py-3.5 sm:px-5">
            <p className="eyebrow !text-gold-dark">Max − Min difference</p>
            <p className="mt-1 text-sm font-semibold text-gold-dark">
              USD {formatAmount(priceStats.spreadUsd)}
            </p>
            <p className="text-xs text-ink-soft">
              AED {formatAmount(priceStats.spreadAed)}
            </p>
          </div>
          <div className="px-4 py-3.5 sm:px-5">
            <p className="eyebrow">Conversion rate</p>
            <p className="mt-1 font-serif text-sm text-ink">
              1 USD = {USD_TO_AED_RATE} AED
            </p>
            <p className="text-xs text-muted">
              Standardized USD ↔ AED comparison
            </p>
          </div>
        </div>
      )}

      {(saveError || exportError) && (
        <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{saveError || exportError}</span>
        </div>
      )}

      {/* Validation Summary */}
      {validation && (
        <div
          className={`flex items-start gap-3 border-l-2 px-4 py-3.5 sm:px-5 sm:py-4 ${
            validation.is_valid
              ? "border-forest bg-forest-soft text-forest"
              : "border-gold bg-gold-soft text-gold-dark"
          }`}
        >
          {validation.is_valid ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="text-sm">
            <p className="font-medium">
              {validation.is_valid
                ? `All ${validation.compared_count} products meet the mandatory requirements.`
                : `${validation.issues.length} compliance issue${validation.issues.length === 1 ? "" : "s"} found.`}
            </p>
            {validation.issues.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-xs text-ink-soft">
                {validation.issues.map((issue) => (
                  <li key={issue}>— {issue}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Mobile Layout Switcher (< md) */}
      <div className="flex items-center justify-between md:hidden">
        <span className="eyebrow">Display layout</span>
        <div className="inline-flex rounded-sm border border-line bg-paper p-0.5">
          <button
            type="button"
            onClick={() => setMobileMode("cards")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
              mobileMode === "cards"
                ? "bg-navy text-ivory"
                : "text-ink-soft"
            }`}
          >
            <LayoutList className="h-3 w-3" />
            Cards
          </button>
          <button
            type="button"
            onClick={() => setMobileMode("table")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
              mobileMode === "table"
                ? "bg-navy text-ivory"
                : "text-ink-soft"
            }`}
          >
            <Table className="h-3 w-3" />
            Table
          </button>
        </div>
      </div>

      {/* Mobile Stacked Criterion Cards (< md when mobileMode === 'cards') */}
      <div
        className={`space-y-3 md:hidden ${
          mobileMode === "cards" ? "block" : "hidden"
        }`}
      >
        {/* Compared Products Summary Strip */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {matrix.products.map((col) => (
            <div
              key={col.product_id}
              className="card bg-parchment/50 p-3.5 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-mono text-xs text-muted">{col.sku}</p>
                <p className="truncate font-serif text-sm text-ink">
                  {col.product_name}
                </p>
                <p className="text-[11px] text-ink-soft">
                  {col.brand} · {col.country}
                </p>
              </div>
              <span className="shrink-0 text-right text-xs font-semibold text-gold-dark">
                {formatColumnPrice(col)}
              </span>
            </div>
          ))}
        </div>

        {/* Criterion-by-criterion cards */}
        {matrix.rows.map((row) => (
          <div key={row.criterion} className="card overflow-hidden">
            <div className="border-b border-line bg-parchment px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-ink">
                {row.criterion}
              </span>
              {row.required && (
                <span className="text-[11px] font-medium text-gold-dark">
                  BOQ Req: {row.required}
                </span>
              )}
            </div>
            <div className="divide-y divide-line">
              {matrix.products.map((col) => {
                const rawVal =
                  row.values[String(col.product_id)] ?? "Not Provided";
                const value = renderCellValue(row.criterion, col, rawVal);
                return (
                  <div
                    key={col.product_id}
                    className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-xs"
                  >
                    <span className="shrink-0 font-mono text-muted">
                      {col.sku}
                    </span>
                    <span
                      className={`text-right ${cellTone(row.criterion, value)}`}
                    >
                      {row.criterion === "Documents" &&
                      col.document_items &&
                      col.document_items.length > 0 ? (
                        <span className="inline-flex flex-wrap justify-end gap-1.5">
                          {col.document_items.map((doc) => (
                            <a
                              key={doc.id}
                              href={getProductDocumentDownloadUrl(doc.id)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-sm border border-line bg-parchment px-2 py-0.5 text-[11px] font-normal not-italic text-ink hover:border-gold hover:text-gold-dark"
                            >
                              <Paperclip className="h-2.5 w-2.5 text-gold-dark" />
                              {doc.title}
                            </a>
                          ))}
                        </span>
                      ) : (
                        value
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Side-by-Side Matrix Table (always on md+, or when mobileMode === 'table') */}
      <div
        className={`card overflow-hidden ${
          mobileMode === "table" ? "block" : "hidden md:block"
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                <th className="sticky left-0 z-10 min-w-[140px] sm:min-w-[200px] border-r border-line bg-parchment px-4 py-4 sm:px-6 sm:py-5 align-bottom">
                  <span className="eyebrow">Criterion</span>
                </th>
                {baseline && (
                  <th className="min-w-[175px] sm:min-w-[205px] border-r border-gold/40 bg-gold-soft/50 px-4 py-4 sm:px-5 sm:py-5 align-top font-normal">
                    <p className="eyebrow !text-gold-dark">
                      BOQ {baseline.boq_number}
                    </p>
                    <p className="mt-1 font-serif text-sm sm:text-base leading-snug text-ink">
                      {baseline.required_product_name}
                    </p>
                    <p className="mt-1.5 text-xs text-ink-soft">
                      Required: {baseline.quantity} {baseline.uom}
                    </p>
                  </th>
                )}
                {matrix.products.map((col) => (
                  <th
                    key={col.product_id}
                    className="min-w-[190px] sm:min-w-[220px] border-r border-line bg-paper px-4 py-4 sm:px-6 sm:py-5 align-top font-normal last:border-r-0"
                  >
                    <p className="font-mono text-xs text-muted">{col.sku}</p>
                    <p className="mt-1 font-serif text-sm sm:text-base leading-snug text-ink">
                      {col.product_name}
                    </p>
                    <p className="mt-1.5 text-xs text-ink-soft">
                      {col.brand} · {col.country}
                    </p>
                    <p className="mt-2.5 text-xs sm:text-sm font-semibold text-gold-dark">
                      {formatColumnPrice(col)}
                    </p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr
                  key={row.criterion}
                  className="border-b border-line last:border-b-0"
                >
                  <td className="sticky left-0 z-10 border-r border-line bg-parchment px-4 py-3 sm:px-6 sm:py-3.5 text-xs sm:text-sm text-ink">
                    {row.criterion}
                  </td>
                  {baseline && (
                    <td className="border-r border-gold/30 bg-gold-soft/30 px-4 py-3 sm:px-5 sm:py-3.5 text-xs sm:text-sm font-medium text-gold-dark">
                      {row.required ?? "—"}
                    </td>
                  )}
                  {matrix.products.map((col) => {
                    const rawVal =
                      row.values[String(col.product_id)] ?? "Not Provided";
                    const value = renderCellValue(row.criterion, col, rawVal);
                    return (
                      <td
                        key={col.product_id}
                        className={`border-r border-line bg-paper px-4 py-3 sm:px-6 sm:py-3.5 text-xs sm:text-sm last:border-r-0 ${cellTone(
                          row.criterion,
                          value
                        )}`}
                      >
                        {row.criterion === "Documents" &&
                        col.document_items &&
                        col.document_items.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {col.document_items.map((doc) => (
                              <a
                                key={doc.id}
                                href={getProductDocumentDownloadUrl(doc.id)}
                                target="_blank"
                                rel="noreferrer"
                                title={doc.document_type_display}
                                className="inline-flex items-center gap-1 rounded-sm border border-line bg-parchment px-2 py-0.5 text-xs font-normal not-italic text-ink hover:border-gold hover:text-gold-dark"
                              >
                                <Paperclip className="h-3 w-3 text-gold-dark" />
                                {doc.title}
                              </a>
                            ))}
                          </div>
                        ) : (
                          value
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
