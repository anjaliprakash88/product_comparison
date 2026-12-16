"use client";

import { FormEvent, useState } from "react";
import {
  AlertCircle,
  BookmarkCheck,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Trash2,
} from "lucide-react";
import { ApiError, downloadComparisonReport } from "@/lib/api";
import type { SavedComparisonRecord } from "@/types/api";

interface SavedComparisonsPanelProps {
  records: SavedComparisonRecord[];
  onOpenRecord: (record: SavedComparisonRecord) => void;
  onRemoveRecord: (comparisonId: number) => void;
  onAuthExpired: () => void;
}

export function SavedComparisonsPanel({
  records,
  onOpenRecord,
  onRemoveRecord,
  onAuthExpired,
}: SavedComparisonsPanelProps) {
  const [quickId, setQuickId] = useState("");
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDownload(
    comparisonId: number,
    format: "excel" | "pdf"
  ) {
    const key = `${comparisonId}-${format}`;
    setExportingKey(key);
    setError(null);
    try {
      await downloadComparisonReport(comparisonId, format);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to download report."
      );
    } finally {
      setExportingKey(null);
    }
  }

  function handleQuickExport(e: FormEvent, format: "excel" | "pdf") {
    e.preventDefault();
    const id = Number(quickId);
    if (!id || id < 1) {
      setError("Enter a valid positive comparison ID.");
      return;
    }
    handleDownload(id, format);
  }

  return (
    <div className="space-y-6">
      {/* Quick Export by ID */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Export Any Saved Comparison by ID
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download Excel or PDF for any comparison saved under your Django
              account.
            </p>
          </div>

          <form className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              value={quickId}
              onChange={(e) => setQuickId(e.target.value)}
              placeholder="Comparison ID (e.g. 1)"
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none w-44"
            />
            <button
              type="button"
              disabled={!quickId || exportingKey !== null}
              onClick={(e) => handleQuickExport(e, "excel")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer transition"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </button>
            <button
              type="button"
              disabled={!quickId || exportingKey !== null}
              onClick={(e) => handleQuickExport(e, "pdf")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition"
            >
              <FileText className="h-3.5 w-3.5" />
              PDF
            </button>
          </form>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Saved List */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">
          Recently Saved Comparisons ({records.length})
        </h3>

        {records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <BookmarkCheck className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">
              No saved comparisons in this browser yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Save a comparison from the Compare Matrix tab to see it here for
              quick re-opening and Excel/PDF export.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {records.map((rec) => (
              <div
                key={rec.comparison_id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-400">
                      Comparison #{rec.comparison_id}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium uppercase text-emerald-700">
                      {rec.status}
                    </span>
                  </div>
                  <h4 className="text-base font-semibold text-slate-900 mt-1.5">
                    {rec.comparison_name}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    {rec.offer_count} offers · Saved{" "}
                    {new Date(rec.saved_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onOpenRecord(rec)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Matrix
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() =>
                        handleDownload(rec.comparison_id, "excel")
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      Excel
                    </button>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => handleDownload(rec.comparison_id, "pdf")}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      PDF
                    </button>
                    <button
                      type="button"
                      aria-label="Remove from local history"
                      onClick={() => onRemoveRecord(rec.comparison_id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

