"use client";

import { FormEvent, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Save,
  Scale,
  ShieldCheck,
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

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
        <div className="h-8 w-8 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-700">
          Comparing products and validating compliance...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-3">
        <div className="flex items-start gap-2.5 text-sm text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to compare selected products</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToProducts}
          className="rounded-lg bg-white border border-rose-200 px-3.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
        >
          Back to Products
        </button>
      </div>
    );
  }

  if (!matrix || matrix.products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-14 text-center">
        <Scale className="h-11 w-11 text-slate-300 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-slate-800">
          No active product comparison yet
        </h3>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Select at least two products from the same category in the Products
          tab to compare specifications, certificates, and suppliers side by
          side.
        </p>
        <button
          type="button"
          onClick={onGoToProducts}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 cursor-pointer"
        >
          Browse Products
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Step 10: Validation Result Banner */}
      {matrix.validation && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            matrix.validation.is_valid
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
              : "border-amber-200 bg-amber-50/80 text-amber-900"
          }`}
        >
          {matrix.validation.is_valid ? (
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="text-xs space-y-1">
            <p className="font-semibold text-sm">
              {matrix.validation.is_valid
                ? `Validation Passed — All ${matrix.validation.compared_count} ${matrix.validation.category_name} products meet mandatory requirements`
                : `Validation Attention — ${matrix.validation.issues.length} compliance issue(s) found`}
            </p>
            {matrix.validation.issues.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
                {matrix.validation.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Save & Export Action Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Side-by-Side Product Comparison Matrix
            </h2>
            <p className="text-xs text-slate-500">
              Comparing {matrix.products.length} products across{" "}
              {matrix.rows.length} criteria.
            </p>
          </div>

          {exportableId ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved #{exportableId}
              </span>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("excel")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {exporting === "excel" ? "Exporting..." : "Export Excel"}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("pdf")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition"
              >
                <FileText className="h-3.5 w-3.5" />
                {exporting === "pdf" ? "Exporting..." : "Export PDF"}
              </button>
            </div>
          ) : (
            productIds.length >= 2 && (
              <form
                onSubmit={handleSave}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter comparison title to save..."
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none sm:w-64"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer transition"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save & Enable Export"}
                </button>
              </form>
            )
          )}
        </div>

        {(saveError || exportError) && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{saveError || exportError}</span>
          </div>
        )}
      </div>

      {/* Matrix Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80">
                <th className="sticky left-0 z-10 bg-slate-50 px-5 py-4 text-xs font-semibold uppercase tracking-wider text-slate-500 min-w-[200px] border-r border-slate-200">
                  Criterion
                </th>
                {matrix.products.map((col) => (
                  <th
                    key={col.product_id}
                    className="px-5 py-4 min-w-[220px] align-top border-r border-slate-100 last:border-r-0"
                  >
                    <div className="font-mono text-xs font-semibold text-indigo-700">
                      {col.sku}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {col.product_name}
                    </div>
                    <div className="text-xs font-normal text-slate-500 mt-0.5">
                      {col.brand} · {col.country}
                    </div>
                    <div className="mt-2 inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      {col.unit_price}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrix.rows.map((row, idx) => (
                <tr
                  key={row.criterion}
                  className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/40"}
                >
                  <td className="sticky left-0 z-10 bg-inherit px-5 py-3.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    {row.criterion}
                  </td>
                  {matrix.products.map((col) => {
                    const value =
                      row.values[String(col.product_id)] ?? "Not Provided";
                    const isMuted =
                      value === "Not Provided" || value === "Not Applicable";
                    const isMissingAlert =
                      row.criterion === "Validation Status" &&
                      value !== "Compliant";
                    const isCompliant =
                      row.criterion === "Validation Status" &&
                      value === "Compliant";

                    return (
                      <td
                        key={col.product_id}
                        className={`px-5 py-3.5 text-xs border-r border-slate-100 last:border-r-0 ${
                          isCompliant
                            ? "text-emerald-700 font-semibold"
                            : isMissingAlert
                              ? "text-amber-700 font-semibold"
                              : isMuted
                                ? "text-slate-400 italic"
                                : "text-slate-800 font-medium"
                        }`}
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
