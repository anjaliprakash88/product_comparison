"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Download, Eye } from "lucide-react";
import {
  ApiError,
  downloadComparisonReport,
  fetchSavedComparisons,
} from "@/lib/api";
import type { SavedComparisonRecord } from "@/types/api";

interface SavedComparisonsPanelProps {
  refreshKey: number;
  onOpenComparison: (
    productIds: number[],
    savedId: number,
    requirementId?: number | null
  ) => void;
  onAuthExpired: () => void;
}

export function SavedComparisonsPanel({
  refreshKey,
  onOpenComparison,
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
          err instanceof Error ? err.message : "Failed to load saved comparisons."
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

  async function handleDownload(comparisonId: number, format: "excel" | "pdf") {
    setExportingKey(`${comparisonId}-${format}`);
    setError(null);
    try {
      await downloadComparisonReport(comparisonId, format);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to download report.");
    } finally {
      setExportingKey(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Archive</p>
        <h1 className="page-title mt-2">Saved Reports</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Saved comparison snapshots, ready to download as Excel or PDF.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="card p-16 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">Loading saved reports…</p>
        </div>
      ) : records.length === 0 ? (
        <div className="card px-8 py-20 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No saved reports yet</h3>
          <p className="mt-2 text-sm text-ink-soft">
            Compare two or more products and save the comparison to see it here.
          </p>
        </div>
      ) : (
        <div className="card divide-y divide-line">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="flex flex-col gap-3.5 px-4 py-4 sm:px-6 sm:py-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-xs text-muted">#{rec.id}</span>
                  <h4 className="truncate font-serif text-lg text-ink">
                    {rec.title || `Comparison #${rec.id}`}
                  </h4>
                  {rec.requirement_baseline?.tender_number && (
                    <span className="tag !border-gold/40 !bg-gold-soft !text-gold-dark">
                      {rec.requirement_baseline.tender_number} · BOQ{" "}
                      {rec.requirement_baseline.boq_number}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-soft">
                  {rec.items.map((it) => it.product_sku).join(" · ")}
                  <span className="mx-2 text-line-strong">|</span>
                  {new Date(rec.created_at).toLocaleString()}
                </p>
              </div>

              <div className="flex w-full sm:w-auto shrink-0 items-center gap-2">
                {rec.items.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenComparison(
                        rec.items.map((it) => it.product),
                        rec.id,
                        rec.requirement ?? null
                      )
                    }
                    className="btn-outline flex-1 sm:flex-initial"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                )}
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() => handleDownload(rec.id, "excel")}
                  className="btn-outline flex-1 sm:flex-initial"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() => handleDownload(rec.id, "pdf")}
                  className="btn-primary flex-1 sm:flex-initial"
                >
                  <Download className="h-3.5 w-3.5" />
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
