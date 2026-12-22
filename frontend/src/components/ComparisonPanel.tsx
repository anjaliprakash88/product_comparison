"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Paperclip,
  Plus,
  Search,
  Tags,
  X,
} from "lucide-react";
import {
  ApiError,
  createRequirementSelection,
  downloadComparisonReport,
  fetchProducts,
  fetchTenderDetail,
  fetchTenders,
  filterSupplierOffers,
  getProductDocumentDownloadUrl,
  saveComparison,
} from "@/lib/api";
import {
  USD_TO_AED_RATE,
  computePriceSpread,
  formatAmount,
  type CurrencyDisplayMode,
} from "@/lib/currency";
import type {
  Brand,
  ComparisonCellStatus,
  ComparisonMatrix,
  ComparisonProductColumn,
  Product,
  SaveComparisonResponse,
  SupplierOfferItem,
  TenderRecord,
  TenderRequirementRecord,
} from "@/types/api";

export type ComparisonReferenceMode = "product" | "requirement";

interface ComparisonPanelProps {
  matrix: ComparisonMatrix | null;
  productIds: number[];
  referenceMode: ComparisonReferenceMode;
  onReferenceModeChange: (mode: ComparisonReferenceMode) => void;
  tenderId: number | null;
  requirementId: number | null;
  onSelectTenderRequirement: (
    tenderId: number | null,
    requirementId: number | null
  ) => void;
  onRunRequirementComparison: (
    requirementId: number,
    productIds: number[]
  ) => void;
  brands: Brand[];
  loading: boolean;
  error: string | null;
  activeSavedId: number | null;
  productsRefreshKey: number;
  onSaved: (res: SaveComparisonResponse) => void;
  onGoToProducts: () => void;
  onGoToAddProduct: () => void;
  onGoToOffers: () => void;
  onBackToTender: (tenderId: number) => void;
  onAuthExpired: () => void;
}

function statusBadgeMeta(status: ComparisonCellStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "match":
      return {
        label: "Match",
        className: "border-forest/30 bg-forest-soft text-forest",
      };
    case "partial_match":
      return {
        label: "Partial Match",
        className: "border-gold/40 bg-gold-soft text-gold-dark",
      };
    case "mismatch":
      return {
        label: "Mismatch",
        className: "border-burgundy/30 bg-burgundy-soft text-burgundy",
      };
    case "not_provided":
      return {
        label: "Not Provided",
        className: "border-line-strong bg-parchment text-muted",
      };
    default:
      return {
        label: "Not Applicable",
        className: "border-line bg-paper text-muted",
      };
  }
}

export function ComparisonPanel({
  matrix,
  productIds,
  referenceMode,
  onReferenceModeChange,
  tenderId,
  requirementId,
  onSelectTenderRequirement,
  onRunRequirementComparison,
  brands,
  loading,
  error,
  activeSavedId,
  productsRefreshKey,
  onSaved,
  onGoToProducts,
  onGoToAddProduct,
  onGoToOffers,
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
  const [currencyMode, setCurrencyMode] =
    useState<CurrencyDisplayMode>("BOTH");

  // Tender Requirement Reference state
  const [tendersList, setTendersList] = useState<TenderRecord[]>([]);
  const [loadingTenders, setLoadingTenders] = useState(false);
  const [activeTender, setActiveTender] = useState<TenderRecord | null>(null);
  const [loadingTenderDetail, setLoadingTenderDetail] = useState(false);

  // Catalogue product filter state (in Tender Requirement mode)
  const [catSearch, setCatSearch] = useState("");
  const [showCatFilters, setShowCatFilters] = useState(false);
  const [catBrandId, setCatBrandId] = useState("");
  const [catCountry, setCatCountry] = useState("");
  const [catMinPrice, setCatMinPrice] = useState("");
  const [catMaxPrice, setCatMaxPrice] = useState("");
  const [catProducts, setCatProducts] = useState<Product[]>([]);
  const [loadingCatProducts, setLoadingCatProducts] = useState(false);
  const [checkedCompareIds, setCheckedCompareIds] = useState<number[]>([]);
  const [autoLoadedReqKey, setAutoLoadedReqKey] = useState<string>("");

  // "Select for Tender" modal state
  const [selectTargetCol, setSelectTargetCol] =
    useState<ComparisonProductColumn | null>(null);
  const [targetOffers, setTargetOffers] = useState<SupplierOfferItem[]>([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [allocQty, setAllocQty] = useState("");
  const [allocNotes, setAllocNotes] = useState("");
  const [submittingSelection, setSubmittingSelection] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const exportableId = savedResult?.comparison_id ?? activeSavedId;

  // Load tenders list when in Tender Requirement mode
  useEffect(() => {
    if (referenceMode !== "requirement") return;
    let cancelled = false;
    async function loadTenders() {
      setLoadingTenders(true);
      try {
        const res = await fetchTenders({ page: 1, pageSize: 50 });
        if (!cancelled) {
          setTendersList(res.results);
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      } finally {
        if (!cancelled) setLoadingTenders(false);
      }
    }
    loadTenders();
    return () => {
      cancelled = true;
    };
  }, [referenceMode, onAuthExpired]);

  // Refresh active tender detail
  const refreshActiveTender = useCallback(
    async (tid: number) => {
      setLoadingTenderDetail(true);
      try {
        const detail = await fetchTenderDetail(tid);
        setActiveTender(detail);
        return detail;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
        return null;
      } finally {
        setLoadingTenderDetail(false);
      }
    },
    [onAuthExpired]
  );

  // Load selected tender details whenever tenderId changes in requirement mode
  useEffect(() => {
    if (referenceMode !== "requirement" || !tenderId) return;
    let cancelled = false;
    async function loadDetail() {
      setLoadingTenderDetail(true);
      try {
        const detail = await fetchTenderDetail(tenderId!);
        if (!cancelled) {
          setActiveTender(detail);
          // If no requirementId is selected yet, default to the first BOQ item
          if (!requirementId && detail.requirements.length > 0) {
            onSelectTenderRequirement(detail.id, detail.requirements[0].id);
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      } finally {
        if (!cancelled) setLoadingTenderDetail(false);
      }
    }
    loadDetail();
    return () => {
      cancelled = true;
    };
  }, [
    referenceMode,
    tenderId,
    requirementId,
    onSelectTenderRequirement,
    onAuthExpired,
  ]);

  const effectiveTender: TenderRecord | null = useMemo(() => {
    if (!tenderId || !activeTender || activeTender.id !== tenderId) return null;
    return activeTender;
  }, [tenderId, activeTender]);

  const activeRequirement: TenderRequirementRecord | null = useMemo(() => {
    if (!effectiveTender || !requirementId) return null;
    return (
      effectiveTender.requirements.find((r) => r.id === requirementId) ?? null
    );
  }, [effectiveTender, requirementId]);

  // Load matching active catalogue products for the selected BOQ requirement
  useEffect(() => {
    if (referenceMode !== "requirement" || !activeRequirement) return;
    let cancelled = false;
    const req = activeRequirement;
    async function loadCatalogue() {
      setLoadingCatProducts(true);
      try {
        const res = await fetchProducts({
          categoryId: req.category,
          classificationId: req.classification ?? null,
          brandId: catBrandId ? Number(catBrandId) : null,
          country: catCountry,
          search: catSearch,
          minPrice: catMinPrice,
          maxPrice: catMaxPrice,
          page: 1,
          pageSize: 50,
        });
        if (cancelled) return;
        setCatProducts(res.results);

        const reqKey = `${req.id}-${productsRefreshKey}`;
        if (autoLoadedReqKey !== reqKey) {
          setAutoLoadedReqKey(reqKey);
          const selectedOnBoq = req.selections.map((s) => s.product);
          const availableIds = res.results.map((p) => p.id);
          const initialIds = Array.from(
            new Set([
              ...selectedOnBoq.filter((id) => availableIds.includes(id)),
              ...availableIds.slice(0, 4),
            ])
          ).slice(0, 4);
          setCheckedCompareIds(initialIds);
          if (initialIds.length >= 1) {
            onRunRequirementComparison(req.id, initialIds);
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      } finally {
        if (!cancelled) setLoadingCatProducts(false);
      }
    }
    loadCatalogue();
    return () => {
      cancelled = true;
    };
  }, [
    referenceMode,
    activeRequirement,
    catSearch,
    catBrandId,
    catCountry,
    catMinPrice,
    catMaxPrice,
    productsRefreshKey,
    autoLoadedReqKey,
    onRunRequirementComparison,
    onAuthExpired,
  ]);

  function handleToggleCatalogueProduct(pid: number) {
    setCheckedCompareIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  }

  function handleCompareCheckedProducts() {
    if (!activeRequirement || checkedCompareIds.length === 0) return;
    onRunRequirementComparison(activeRequirement.id, checkedCompareIds);
  }

  async function openSelectForTenderModal(col: ComparisonProductColumn) {
    if (!activeRequirement) return;
    setSelectTargetCol(col);
    setSelectionError(null);
    setSelectedOfferId("");
    setTargetOffers([]);
    const rem =
      activeRequirement.selection_summary?.remaining_quantity ??
      activeRequirement.quantity;
    setAllocQty(Number(rem) > 0 ? rem : activeRequirement.quantity);
    setAllocNotes("");

    setLoadingOffers(true);
    try {
      const res = await filterSupplierOffers(
        { product_id: col.product_id },
        1,
        25
      );
      const today = new Date().toISOString().slice(0, 10);
      const validOffers = res.results.filter(
        (o) =>
          o.offer_status !== "expired" &&
          o.offer_status !== "withdrawn" &&
          (!o.valid_until || o.valid_until >= today)
      );
      setTargetOffers(validOffers);
    } catch {
      // Supplier offer is optional
    } finally {
      setLoadingOffers(false);
    }
  }

  async function handleConfirmTenderSelection(e: FormEvent) {
    e.preventDefault();
    if (!activeRequirement || !activeTender || !selectTargetCol) return;
    const qtyNum = Number(allocQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setSelectionError("Allocated quantity must be greater than zero.");
      return;
    }

    setSubmittingSelection(true);
    setSelectionError(null);
    try {
      await createRequirementSelection(activeRequirement.id, {
        product: selectTargetCol.product_id,
        supplier_offer: selectedOfferId ? Number(selectedOfferId) : null,
        selected_quantity: allocQty.trim(),
        compliance_notes: allocNotes.trim(),
      });
      await refreshActiveTender(activeTender.id);
      setSelectionNotice(
        `Mapped ${selectTargetCol.sku} (${allocQty.trim()} ${activeRequirement.uom}) to BOQ ${activeRequirement.boq_number}.`
      );
      setSelectTargetCol(null);
      setSelectedOfferId("");
      setAllocQty("");
      setAllocNotes("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setSelectionError(
        err instanceof Error
          ? err.message
          : "Failed to map product to BOQ requirement."
      );
    } finally {
      setSubmittingSelection(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const effectiveReqId =
      referenceMode === "requirement"
        ? (requirementId ?? matrix?.requirement_baseline?.id ?? null)
        : null;
    const effectiveIds =
      productIds.length >= 1
        ? productIds
        : (matrix?.products.map((p) => p.product_id) ?? []);
    if (!title.trim() || (!effectiveReqId && effectiveIds.length < 2)) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveComparison({
        title: title.trim(),
        product_ids: effectiveIds,
        requirement_id: effectiveReqId,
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

  const baseline = matrix?.requirement_baseline ?? null;
  const isRequirementMode = referenceMode === "requirement";
  const selectedProductIdsOnBoq = useMemo(
    () => new Set(activeRequirement?.selections.map((s) => s.product) ?? []),
    [activeRequirement]
  );

  const priceStats = useMemo(() => {
    if (!matrix || matrix.products.length === 0) return null;
    return computePriceSpread(
      matrix.products.map((col) => ({
        amount: col.unit_price_usd ?? null,
        currency: "USD",
      }))
    );
  }, [matrix]);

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

  const reqSummary = activeRequirement?.selection_summary;
  const reqMappingLabel = reqSummary?.is_fully_mapped
    ? "Mapped"
    : reqSummary?.is_partially_mapped
      ? "Partially Mapped"
      : "Unmapped";
  const reqMappingTone = reqSummary?.is_fully_mapped
    ? "border-forest/30 bg-forest-soft text-forest"
    : reqSummary?.is_partially_mapped
      ? "border-gold/40 bg-gold-soft text-gold-dark"
      : "border-line-strong bg-parchment text-muted";

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header + Reference Mode Switcher */}
      <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">
            {isRequirementMode
              ? "Tender Requirement Comparison"
              : matrix?.validation
                ? `${matrix.validation.category_name} · ${matrix.products.length} products · ${matrix.rows.length} criteria`
                : "Product Comparison"}
          </p>
          <h1 className="page-title mt-1.5 sm:mt-2">Comparison</h1>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Two Reference Modes: Existing Product vs Tender Requirement */}
          <div className="inline-flex rounded-sm border border-line bg-paper p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onReferenceModeChange("product")}
              className={`cursor-pointer rounded-sm px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                referenceMode === "product"
                  ? "bg-navy text-ivory"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              Existing Product
            </button>
            <button
              type="button"
              onClick={() => onReferenceModeChange("requirement")}
              className={`cursor-pointer rounded-sm px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                referenceMode === "requirement"
                  ? "bg-navy text-ivory"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              Tender Requirement
            </button>
          </div>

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

          {matrix && matrix.products.length > 0 && (
            <>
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
                (isRequirementMode || matrix.products.length >= 2) && (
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
                      className="input sm:!w-60"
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
            </>
          )}
        </div>
      </div>

      {/* =================================================================
          TENDER REQUIREMENT REFERENCE CONTROLS & CATALOGUE PICKER
         ================================================================= */}
      {isRequirementMode && (
        <div className="space-y-4">
          {/* Tender & BOQ Selector Bar */}
          <div className="card bg-parchment/50 p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-5">
                <label className="field-label">1 · Choose tender</label>
                <select
                  value={tenderId ?? ""}
                  disabled={loadingTenders}
                  onChange={(e) => {
                    const nextTid = e.target.value
                      ? Number(e.target.value)
                      : null;
                    setAutoLoadedReqKey("");
                    setCheckedCompareIds([]);
                    onSelectTenderRequirement(nextTid, null);
                  }}
                  className="input text-xs"
                >
                  <option value="">
                    {loadingTenders ? "Loading tenders…" : "Select a tender…"}
                  </option>
                  {tendersList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tender_number} ({t.tender_type}) — {t.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-5">
                <label className="field-label">2 · Choose BOQ item</label>
                <select
                  value={requirementId ?? ""}
                  disabled={!effectiveTender || loadingTenderDetail}
                  onChange={(e) => {
                    const nextRid = e.target.value
                      ? Number(e.target.value)
                      : null;
                    setAutoLoadedReqKey("");
                    setCheckedCompareIds([]);
                    onSelectTenderRequirement(tenderId, nextRid);
                  }}
                  className="input text-xs"
                >
                  <option value="">
                    {!effectiveTender
                      ? "Select a tender first…"
                      : effectiveTender.requirements.length === 0
                        ? "No BOQ requirements in this tender"
                        : "Select a BOQ requirement…"}
                  </option>
                  {effectiveTender?.requirements.map((r) => (
                    <option key={r.id} value={r.id}>
                      BOQ {r.boq_number} — {r.required_product_name} (
                      {r.quantity} {r.uom})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2 lg:col-span-2 lg:justify-end">
                {effectiveTender && (
                  <button
                    type="button"
                    onClick={() => onBackToTender(effectiveTender.id)}
                    className="btn-outline w-full lg:w-auto"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Tender
                  </button>
                )}
              </div>
            </div>

            {/* Active BOQ Reference & Allocation Progress Strip */}
            {activeRequirement && effectiveTender && (
              <div className="rounded-sm border border-gold/40 bg-gold-soft/40 p-4 space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-sm bg-navy px-2 py-0.5 font-mono text-xs font-semibold text-ivory">
                        BOQ {activeRequirement.boq_number}
                      </span>
                      {activeRequirement.category_name && (
                        <span className="tag">
                          {activeRequirement.category_name}
                        </span>
                      )}
                      {activeRequirement.classification_name && (
                        <span className="tag">
                          {activeRequirement.classification_name}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${reqMappingTone}`}
                      >
                        {reqMappingLabel}
                      </span>
                    </div>
                    <p className="font-serif text-base sm:text-lg text-ink">
                      {activeRequirement.required_product_name}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
                      <span>
                        Required:{" "}
                        <strong className="text-ink">
                          {activeRequirement.quantity} {activeRequirement.uom}
                        </strong>
                      </span>
                      <span>
                        Allocated:{" "}
                        <strong className="text-forest">
                          {reqSummary?.selected_quantity ?? "0"}{" "}
                          {activeRequirement.uom}
                        </strong>
                      </span>
                      <span>
                        Remaining:{" "}
                        <strong className="text-ink">
                          {reqSummary?.remaining_quantity ??
                            activeRequirement.quantity}{" "}
                          {activeRequirement.uom}
                        </strong>
                      </span>
                      {activeRequirement.buyer_target_price && (
                        <span>
                          Target Price:{" "}
                          <strong className="text-ink">
                            {effectiveTender.currency}{" "}
                            {activeRequirement.buyer_target_price}
                          </strong>
                        </span>
                      )}
                      {activeRequirement.delivery_period && (
                        <span>
                          Delivery: {activeRequirement.delivery_period}
                        </span>
                      )}
                      {activeRequirement.warranty && (
                        <span>Warranty: {activeRequirement.warranty}</span>
                      )}
                    </div>
                  </div>

                  {/* Quick links to Add Product / Supplier Offer while preserving BOQ context */}
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={onGoToAddProduct}
                      className="btn-outline !py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add New Product
                    </button>
                    <button
                      type="button"
                      onClick={onGoToOffers}
                      className="btn-outline !py-1.5 text-xs"
                    >
                      <Tags className="h-3.5 w-3.5" />
                      Add Supplier Offer
                    </button>
                  </div>
                </div>

                {/* Current BOQ Selections Summary */}
                {activeRequirement.selections.length > 0 && (
                  <div className="border-t border-gold/25 pt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="eyebrow !text-forest">Mapped:</span>
                    {activeRequirement.selections.map((sel) => (
                      <span
                        key={sel.id}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-forest/30 bg-paper px-2.5 py-1 text-xs text-ink"
                      >
                        <CheckCircle2 className="h-3 w-3 text-forest" />
                        <span className="font-mono font-semibold">
                          {sel.product_sku}
                        </span>
                        <span>
                          ({sel.selected_quantity} {activeRequirement.uom})
                        </span>
                        {sel.supplier_name && (
                          <span className="text-muted">
                            · {sel.supplier_name}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Selection Success Banner */}
            {selectionNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-forest/30 bg-forest-soft p-3 text-sm text-forest">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{selectionNotice}</span>
                </div>
                <div className="flex items-center gap-2">
                  {activeTender && (
                    <button
                      type="button"
                      onClick={() => onBackToTender(activeTender.id)}
                      className="btn-primary !py-1.5 text-xs"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Back to Tender
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectionNotice(null)}
                    className="cursor-pointer p-1 text-forest/70 hover:text-forest"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Catalogue Products Filter & Picker for Active BOQ Requirement */}
            {activeRequirement && (
              <div className="space-y-3 border-t border-line pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="eyebrow">
                      3 · Choose products ({catProducts.length})
                    </p>
                    <p className="text-xs text-ink-soft">
                      Tick the products to compare, then press Compare
                      Selected. Use &ldquo;Select for Tender&rdquo; under a
                      product to add it to this BOQ item.
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCatFilters((v) => !v)}
                      className="btn-outline"
                    >
                      {showCatFilters ? "Hide filters" : "Filters"}
                    </button>
                    <button
                      type="button"
                      disabled={checkedCompareIds.length === 0 || loading}
                      onClick={handleCompareCheckedProducts}
                      className="btn-gold"
                    >
                      Compare Selected ({checkedCompareIds.length})
                    </button>
                  </div>
                </div>

                {/* Search, Brand, Country, Price Filters */}
                <div
                  className={`${
                    showCatFilters ? "grid" : "hidden"
                  } grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5`}
                >
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                    <input
                      type="text"
                      value={catSearch}
                      onChange={(e) => setCatSearch(e.target.value)}
                      placeholder="Search SKU, name, brand…"
                      className="input !pl-9 text-xs"
                    />
                  </div>
                  <select
                    value={catBrandId}
                    onChange={(e) => setCatBrandId(e.target.value)}
                    className="input text-xs"
                  >
                    <option value="">All brands</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={catCountry}
                    onChange={(e) => setCatCountry(e.target.value)}
                    placeholder="Country of origin"
                    className="input text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={catMinPrice}
                    onChange={(e) => setCatMinPrice(e.target.value)}
                    placeholder="Min price (USD)"
                    className="input text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={catMaxPrice}
                    onChange={(e) => setCatMaxPrice(e.target.value)}
                    placeholder="Max price (USD)"
                    className="input text-xs"
                  />
                </div>

                {/* Product Checkboxes Strip */}
                {loadingCatProducts ? (
                  <p className="text-xs text-muted">
                    Loading matching catalogue products…
                  </p>
                ) : catProducts.length === 0 ? (
                  <div className="rounded-sm border border-dashed border-line-strong bg-paper p-5 text-center space-y-2.5">
                    <p className="text-sm font-medium text-ink">
                      No matching active products found in the catalogue
                    </p>
                    <p className="text-xs text-ink-soft">
                      Add a new product to the Product Master for category{" "}
                      <strong>{activeRequirement.category_name}</strong> or
                      adjust the filters above. Your tender &amp; BOQ context
                      will be preserved.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={onGoToAddProduct}
                        className="btn-primary !py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add New Product
                      </button>
                      {(catSearch ||
                        catBrandId ||
                        catCountry ||
                        catMinPrice ||
                        catMaxPrice) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCatSearch("");
                            setCatBrandId("");
                            setCatCountry("");
                            setCatMinPrice("");
                            setCatMaxPrice("");
                          }}
                          className="btn-outline !py-1.5 text-xs"
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {catProducts.map((p) => {
                      const isChecked = checkedCompareIds.includes(p.id);
                      const isMapped = selectedProductIdsOnBoq.has(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-sm border px-3 py-2.5 text-xs transition ${
                            isChecked
                              ? "border-gold bg-gold-soft/50"
                              : "border-line bg-paper hover:border-line-strong"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleCatalogueProduct(p.id)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono font-semibold text-ink truncate">
                                {p.sku}
                              </span>
                              {isMapped && (
                                <span className="rounded-sm bg-forest-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase text-forest">
                                  Selected
                                </span>
                              )}
                            </div>
                            <p className="truncate font-medium text-ink">
                              {p.name}
                            </p>
                            <p className="truncate text-[11px] text-muted">
                              {p.brand_name || "—"} ·{" "}
                              {p.country_of_origin || "—"} ·{" "}
                              {p.unit_price
                                ? `${p.currency} ${p.unit_price}`
                                : "No price"}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          LOADING / ERROR / EMPTY MATRIX STATES
         ================================================================= */}
      {loading && (
        <div className="card p-12 sm:p-16 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">
            Comparing products and validating compliance…
          </p>
        </div>
      )}

      {!loading && error && (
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
          {!isRequirementMode && (
            <button
              type="button"
              onClick={onGoToProducts}
              className="btn-outline mt-6 w-full sm:w-auto"
            >
              Back to products
            </button>
          )}
        </div>
      )}

      {!loading && !error && (!matrix || matrix.products.length === 0) && (
        <div className="card px-5 py-14 sm:px-8 sm:py-20 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">
            {isRequirementMode
              ? activeRequirement
                ? "Select products above to compare"
                : "Select a Tender & BOQ Requirement"
              : "No comparison yet"}
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            {isRequirementMode
              ? activeRequirement
                ? "Check one or more matching catalogue products above and click Compare Selected to evaluate them against this BOQ requirement."
                : "Choose a Tender and BOQ Requirement above to compare active catalogue products against the buyer's technical and commercial requirements."
              : "Select at least two products from the same category to compare their specifications, certificates and suppliers side by side."}
          </p>
          {!isRequirementMode && (
            <button
              type="button"
              onClick={onGoToProducts}
              className="btn-primary mt-8 w-full sm:w-auto"
            >
              Browse products
            </button>
          )}
        </div>
      )}

      {/* =================================================================
          COMPARISON MATRIX RESULTS (BOTH MODES)
         ================================================================= */}
      {!loading && !error && matrix && matrix.products.length > 0 && (
        <>
          {/* Unit Price Range & Max - Min Difference Summary (Commercial Only) */}
          {priceStats && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-y border-line py-3 text-xs text-ink-soft">
              <span>
                Min <strong className="text-forest">USD {formatAmount(priceStats.minUsd)}</strong>{" "}
                <span className="text-muted">(AED {formatAmount(priceStats.minAed)})</span>
              </span>
              <span>
                Max <strong className="text-ink">USD {formatAmount(priceStats.maxUsd)}</strong>{" "}
                <span className="text-muted">(AED {formatAmount(priceStats.maxAed)})</span>
              </span>
              <span>
                Difference <strong className="text-gold-dark">USD {formatAmount(priceStats.spreadUsd)}</strong>{" "}
                <span className="text-muted">(AED {formatAmount(priceStats.spreadAed)})</span>
              </span>
              <span className="text-muted sm:ml-auto">1 USD = {USD_TO_AED_RATE} AED</span>
            </div>
          )}

          {(saveError || exportError) && (
            <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{saveError || exportError}</span>
            </div>
          )}

          {/* Validation Summary */}
          {matrix.validation && !matrix.validation.is_valid && (
            <div
              className={`flex items-start gap-3 border-l-2 px-4 py-3.5 sm:px-5 sm:py-4 ${
                matrix.validation.is_valid
                  ? "border-forest bg-forest-soft text-forest"
                  : "border-gold bg-gold-soft text-gold-dark"
              }`}
            >
              {matrix.validation.is_valid ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div className="text-sm">
                <p className="font-medium">
                  {matrix.validation.is_valid
                    ? `All ${matrix.validation.compared_count} compared product${matrix.validation.compared_count === 1 ? "" : "s"} meet mandatory technical & certificate requirements.`
                    : `${matrix.validation.issues.length} mandatory compliance issue${matrix.validation.issues.length === 1 ? "" : "s"} found (a lower price does not override mandatory mismatches).`}
                </p>
                {matrix.validation.issues.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-ink-soft">
                    {matrix.validation.issues.map((issue) => (
                      <li key={issue}>— {issue}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Mobile Stacked Criterion Cards (< md) */}
          <div className="space-y-3 md:hidden">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {matrix.products.map((col) => (
                <div
                  key={col.product_id}
                  className="card bg-parchment/50 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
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
                  {isRequirementMode && activeRequirement && (
                    <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
                      {col.technical_match_percent != null && (
                        <span
                          className={`text-[11px] font-semibold ${
                            col.has_mandatory_mismatch
                              ? "text-burgundy"
                              : col.technical_match_percent >= 80
                                ? "text-forest"
                                : "text-gold-dark"
                          }`}
                        >
                          {col.technical_match_percent}% Spec match
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openSelectForTenderModal(col)}
                        className="btn-primary !py-1 !px-2.5 text-[11px]"
                      >
                        <Check className="h-3 w-3" />
                        Select for Tender
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {matrix.rows.map((row) => (
              <div key={row.criterion} className="card overflow-hidden">
                <div className="border-b border-line bg-parchment px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.1em] text-ink">
                    {row.criterion}
                  </span>
                  {row.required && (
                    <span className="text-[11px] font-medium text-gold-dark">
                      Req: {row.required}
                    </span>
                  )}
                </div>
                <div className="divide-y divide-line">
                  {matrix.products.map((col) => {
                    const rawVal =
                      row.values[String(col.product_id)] ?? "Not Provided";
                    const value = renderCellValue(row.criterion, col, rawVal);
                    const cellStatus = row.statuses?.[String(col.product_id)];
                    const badge = cellStatus
                      ? statusBadgeMeta(cellStatus)
                      : null;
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
                          {value}
                          {badge && cellStatus !== "not_applicable" && (
                            <span
                              className={`ml-1.5 inline-block rounded-sm border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Side-by-Side Matrix Table (md+ or mobile table mode) */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line-strong">
                    <th className="sticky left-0 z-10 min-w-[140px] sm:min-w-[190px] border-r border-line bg-parchment px-4 py-4 sm:px-6 sm:py-5 align-bottom">
                      <span className="eyebrow">Criterion</span>
                    </th>
                    {baseline && (
                      <th className="min-w-[185px] sm:min-w-[215px] border-r border-gold/40 bg-gold-soft/50 px-4 py-4 sm:px-5 sm:py-5 align-top font-normal">
                        <p className="eyebrow !text-gold-dark">
                          Requirement · BOQ {baseline.boq_number}
                        </p>
                        <p className="mt-1 font-serif text-sm sm:text-base leading-snug text-ink">
                          {baseline.required_product_name}
                        </p>
                        <p className="mt-1.5 text-xs text-ink-soft">
                          Qty: {baseline.quantity} {baseline.uom}
                        </p>
                        {baseline.buyer_target_price && (
                          <p className="mt-1 text-xs font-semibold text-gold-dark">
                            Target: {baseline.currency}{" "}
                            {baseline.buyer_target_price}
                          </p>
                        )}
                      </th>
                    )}
                    {matrix.products.map((col) => {
                      const alreadyMapped = selectedProductIdsOnBoq.has(
                        col.product_id
                      );
                      return (
                        <th
                          key={col.product_id}
                          className="min-w-[205px] sm:min-w-[235px] border-r border-line bg-paper px-4 py-4 sm:px-5 sm:py-5 align-top font-normal last:border-r-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-mono text-xs text-muted">
                              {col.sku}
                            </p>
                            {isRequirementMode &&
                              col.technical_match_percent != null && (
                                <span
                                  className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold ${
                                    col.has_mandatory_mismatch
                                      ? "border-burgundy/30 bg-burgundy-soft text-burgundy"
                                      : col.technical_match_percent >= 80
                                        ? "border-forest/30 bg-forest-soft text-forest"
                                        : "border-gold/40 bg-gold-soft text-gold-dark"
                                  }`}
                                >
                                  {col.technical_match_percent}% Spec match
                                </span>
                              )}
                          </div>
                          <p className="mt-1 font-serif text-sm sm:text-base leading-snug text-ink">
                            {col.product_name}
                          </p>
                          <p className="mt-1 text-xs text-ink-soft">
                            {col.brand} · {col.country}
                          </p>
                          <p className="mt-2 text-xs sm:text-sm font-semibold text-gold-dark">
                            {formatColumnPrice(col)}
                          </p>

                          {/* Select for Tender Action (Tender Requirement Mode Only) */}
                          {isRequirementMode && activeRequirement && (
                            <div className="mt-3 pt-2.5 border-t border-line flex items-center gap-2">
                              {alreadyMapped ? (
                                <span className="inline-flex items-center gap-1 rounded-sm border border-forest/30 bg-forest-soft px-2.5 py-1 text-[11px] font-semibold text-forest">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Mapped to BOQ
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openSelectForTenderModal(col)}
                                  className="btn-primary w-full !py-1.5 text-xs"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Select for Tender
                                </button>
                              )}
                            </div>
                          )}
                        </th>
                      );
                    })}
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
                        const value = renderCellValue(
                          row.criterion,
                          col,
                          rawVal
                        );
                        const cellStatus =
                          row.statuses?.[String(col.product_id)];
                        const badge = cellStatus
                          ? statusBadgeMeta(cellStatus)
                          : null;

                        return (
                          <td
                            key={col.product_id}
                            className={`border-r border-line bg-paper px-4 py-3 sm:px-5 sm:py-3.5 text-xs sm:text-sm last:border-r-0 ${cellTone(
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
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span>{value}</span>
                                {badge &&
                                  cellStatus !== "not_applicable" &&
                                  row.criterion !== "Validation Status" && (
                                    <span
                                      className={`inline-block rounded-sm border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em] not-italic ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                  )}
                              </div>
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
        </>
      )}

      {/* =================================================================
          SELECT FOR TENDER ALLOCATION MODAL
         ================================================================= */}
      {selectTargetCol && activeRequirement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleConfirmTenderSelection}
            className="card w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow !text-gold-dark">
                  Select for Tender · BOQ {activeRequirement.boq_number}
                </p>
                <h3 className="section-title mt-1">
                  {selectTargetCol.sku} — {selectTargetCol.product_name}
                </h3>
                <p className="mt-1 text-xs text-ink-soft">
                  Remaining BOQ Quantity:{" "}
                  <strong className="text-ink">
                    {reqSummary?.remaining_quantity ??
                      activeRequirement.quantity}{" "}
                    {activeRequirement.uom}
                  </strong>{" "}
                  of {activeRequirement.quantity} {activeRequirement.uom}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectTargetCol(null)}
                className="cursor-pointer p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mandatory Compliance Mismatch Warning (before confirmation) */}
            {selectTargetCol.has_mandatory_mismatch &&
              selectTargetCol.mandatory_issues &&
              selectTargetCol.mandatory_issues.length > 0 && (
                <div className="rounded-sm border border-burgundy/40 bg-burgundy-soft p-3 text-xs text-burgundy space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Mandatory Compliance Mismatches Identified
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {selectTargetCol.mandatory_issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                  <p className="pt-1 text-[11px]">
                    Review these technical or certificate deviations carefully
                    before confirming selection.
                  </p>
                </div>
              )}

            {selectionError && (
              <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-xs text-burgundy">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{selectionError}</span>
              </div>
            )}

            <div>
              <label className="field-label">
                Supplier Offer / Distributor (Optional)
              </label>
              <select
                value={selectedOfferId}
                disabled={loadingOffers}
                onChange={(e) => setSelectedOfferId(e.target.value)}
                className="input text-xs"
              >
                <option value="">
                  {loadingOffers
                    ? "Loading valid supplier offers…"
                    : targetOffers.length === 0
                      ? "No active supplier offers — use catalogue product price"
                      : "Select a valid supplier offer (optional)"}
                </option>
                {targetOffers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.supplier_name} — {o.currency} {o.unit_price}
                    {o.delivery_days ? ` · ${o.delivery_days}d delivery` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">
                Allocated Quantity ({activeRequirement.uom}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={allocQty}
                onChange={(e) => setAllocQty(e.target.value)}
                placeholder={`Up to ${reqSummary?.remaining_quantity ?? activeRequirement.quantity}`}
                className="input text-xs"
              />
            </div>

            <div>
              <label className="field-label">
                Selection / Compliance Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={allocNotes}
                onChange={(e) => setAllocNotes(e.target.value)}
                placeholder="Commercial or technical remarks for this allocation…"
                className="input text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setSelectTargetCol(null)}
                className="btn-outline"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingSelection}
                className="btn-primary"
              >
                {submittingSelection
                  ? "Mapping to BOQ…"
                  : "Confirm Selection"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
