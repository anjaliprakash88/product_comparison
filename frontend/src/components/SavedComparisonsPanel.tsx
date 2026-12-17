"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  BookmarkCheck,
  Download,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import {
  ApiError,
  downloadComparisonReport,
  fetchSavedComparisons,
} from "@/lib/api";
import type { SavedComparisonRecord } from "@/types/api";

interface SavedComparisonsPanelProps {
  refreshKey: number;
  onAuthExpired: () => void;
}

export function SavedComparisonsPanel({
  refreshKey,
  onAuthExpired,
}: SavedComparisonsPanelProps) {
  const [records, setRecords] = useState<SavedComparisonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchSavedComparisons();
        if (!cancelled) setRecords(data);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load saved comparisons."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, onAuthExpired]);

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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Saved Comparisons & Report Exports
        </h2>
        <p className="text-xs text-slate-500">
          All saved product comparison snapshots stored in PostgreSQL.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-36 rounded-2xl border border-slate-200 bg-white p-5 animate-pulse"
            />
          ))}
        </div>
      ) : records.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <BookmarkCheck className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700">
            No saved comparisons yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Compare 2 or more products and click &quot;Save &amp; Enable
            Export&quot; to store them here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div>
                <span className="font-mono text-xs text-slate-400">
                  Comparison #{rec.id}
                </span>
                <h4 className="text-base font-semibold text-slate-900 mt-1">
                  {rec.title || `Comparison #${rec.id}`}
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  {rec.items.length} products (
                  {rec.items.map((it) => it.product_sku).join(", ")}) ·{" "}
                  {new Date(rec.created_at).toLocaleString()}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() => handleDownload(rec.id, "excel")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <Download className="h-3 w-3" />
                  Excel
                </button>
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() => handleDownload(rec.id, "pdf")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <Download className="h-3 w-3" />
                  PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
