"use client";

import { FormEvent, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import { ApiError, downloadComparisonReport, saveComparison } from "@/lib/api";
import type { ComparisonMatrix, SaveComparisonResponse } from "@/types/api";

interface ComparisonPanelProps {
  matrix: ComparisonMatrix | null;
  productIds: number[];
  loading: boolean;
  error: string | null;
  activeSavedId: number | null;
  onSaved: (res: SaveComparisonResponse) => void;
  onGoToProducts: () => void;
  onAuthExpired: () => void;
}

export function ComparisonPanel({
  matrix,
  productIds,
  loading,
  error,
  activeSavedId,
  onSaved,
  onGoToProducts,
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

  const exportableId = savedResult?.comparison_id ?? activeSavedId;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || productIds.length < 2) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveComparison({
        title: title.trim(),
        product_ids: productIds,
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
      <h1 className="page-title mt-2">Comparison</h1>
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-8">
        {header}
        <div className="card p-16 text-center">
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
      <div className="space-y-8">
        {header}
        <div className="card border-burgundy/30 p-8">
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
            className="btn-outline mt-6"
          >
            Back to products
          </button>
        </div>
      </div>
    );
  }

  if (!matrix || matrix.products.length === 0) {
    return (
      <div className="space-y-8">
        {header}
        <div className="card px-8 py-20 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No comparison yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            Select at least two products from the same category to compare
            their specifications, certificates and suppliers side by side.
          </p>
          <button
            type="button"
            onClick={onGoToProducts}
            className="btn-primary mt-8"
          >
            Browse products
          </button>
        </div>
      </div>
    );
  }

  const { validation } = matrix;

  return (
    <div className="space-y-8">
      {/* Header + Actions */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">
            {validation?.category_name ?? "Product"} · {matrix.products.length}{" "}
            products · {matrix.rows.length} criteria
          </p>
          <h1 className="page-title mt-2">Comparison</h1>
        </div>

        {exportableId ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-forest">
              <CheckCircle2 className="h-4 w-4" />
              Saved as #{exportableId}
            </span>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport("excel")}
              className="btn-outline"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting === "excel" ? "Exporting…" : "Excel"}
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport("pdf")}
              className="btn-primary"
            >
              <FileText className="h-3.5 w-3.5" />
              {exporting === "pdf" ? "Exporting…" : "PDF"}
            </button>
          </div>
        ) : (
          productIds.length >= 2 && (
            <form
              onSubmit={handleSave}
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Comparison title"
                className="input sm:!w-64"
              />
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Saving…" : "Save comparison"}
              </button>
            </form>
          )
        )}
      </div>

      {(saveError || exportError) && (
        <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{saveError || exportError}</span>
        </div>
      )}

      {/* Validation Summary */}
      {validation && (
        <div
          className={`flex items-start gap-3 border-l-2 px-5 py-4 ${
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

      {/* Matrix */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                <th className="sticky left-0 z-10 min-w-[200px] border-r border-line bg-parchment px-6 py-5 align-bottom">
                  <span className="eyebrow">Criterion</span>
                </th>
                {matrix.products.map((col) => (
                  <th
                    key={col.product_id}
                    className="min-w-[220px] border-r border-line bg-paper px-6 py-5 align-top font-normal last:border-r-0"
                  >
                    <p className="font-mono text-xs text-muted">{col.sku}</p>
                    <p className="mt-1 font-serif text-base leading-snug text-ink">
                      {col.product_name}
                    </p>
                    <p className="mt-2 text-xs text-ink-soft">
                      {col.brand} · {col.country}
                    </p>
                    <p className="mt-3 text-sm font-semibold text-gold-dark">
                      {col.unit_price}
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
                  <td className="sticky left-0 z-10 border-r border-line bg-parchment px-6 py-3.5 text-sm text-ink">
                    {row.criterion}
                  </td>
                  {matrix.products.map((col) => {
                    const value =
                      row.values[String(col.product_id)] ?? "Not Provided";
                    const isMuted =
                      value === "Not Provided" || value === "Not Applicable";
                    const isStatus = row.criterion === "Validation Status";
                    const tone = isStatus
                      ? value === "Compliant"
                        ? "text-forest font-medium"
                        : "text-burgundy font-medium"
                      : isMuted
                        ? "text-muted italic"
                        : "text-ink-soft";

                    return (
                      <td
                        key={col.product_id}
                        className={`border-r border-line bg-paper px-6 py-3.5 text-sm last:border-r-0 ${tone}`}
                      >
                        {value}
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
