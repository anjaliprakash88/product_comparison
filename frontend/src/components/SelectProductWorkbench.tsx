"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Paperclip,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  ApiError,
  deleteProductDocument,
  fetchProducts,
  getProductDocumentDownloadUrl,
  uploadProductDocument,
} from "@/lib/api";
import {
  USD_TO_AED_RATE,
  computePriceSpread,
  formatAmount,
  formatDualPrice,
  type CurrencyDisplayMode,
} from "@/lib/currency";
import type {
  Brand,
  Product,
  ProductCategory,
  ProductClassification,
  ProductDocumentType,
} from "@/types/api";

interface SelectProductWorkbenchProps {
  categories: ProductCategory[];
  classifications: ProductClassification[];
  brands: Brand[];
  selectedProducts: Product[];
  onToggleProduct: (product: Product) => void;
  onRunComparison: () => void;
  onAuthExpired: () => void;
  refreshKey: number;
}

interface RequirementRow {
  key: string;
  label: string;
  sourceValue: string;
  getProductValue: (p: Product) => string;
  isMatch: (p: Product) => boolean;
}

const CARDS_PER_PAGE = 4;

function getSpecValue(product: Product, attrName: string): string {
  const found = product.specifications.find(
    (s) => s.attribute_name.toLowerCase() === attrName.toLowerCase()
  );
  if (!found) return "Not Provided";
  const raw =
    found.value_text ||
    (Array.isArray(found.value_json)
      ? found.value_json.map(String).join(", ")
      : "");
  if (!raw) return "Not Provided";
  return found.unit ? `${raw} ${found.unit}` : raw;
}

function getCertNames(product: Product): string {
  if (!product.certificates.length) return "Not Provided";
  return product.certificates.map((c) => c.certificate_name).join(", ");
}

function formatPrice(
  product: Product,
  mode: CurrencyDisplayMode = "BOTH"
): string {
  return formatDualPrice(product.unit_price, product.currency, mode);
}

export function SelectProductWorkbench({
  categories,
  classifications,
  brands,
  selectedProducts,
  onToggleProduct,
  onRunComparison,
  onAuthExpired,
  refreshKey,
}: SelectProductWorkbenchProps) {
  const [categoryId, setCategoryId] = useState("");
  const [classificationId, setClassificationId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [country, setCountry] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [filterCurrency, setFilterCurrency] = useState<"USD" | "AED">("USD");
  const [currencyMode, setCurrencyMode] =
    useState<CurrencyDisplayMode>("BOTH");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [expandedCardId, setExpandedCardId] = useState<number | null>(null);
  // Quick document uploader modal/drawer for existing products
  const [docTargetProduct, setDocTargetProduct] = useState<Product | null>(
    null
  );
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadType, setUploadType] =
    useState<ProductDocumentType>("datasheet");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [localDocRefresh, setLocalDocRefresh] = useState(0);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceProductId, setSourceProductId] = useState<number | null>(null);
  const [cardPage, setCardPage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
      setCardPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchProducts({
          categoryId: categoryId ? Number(categoryId) : null,
          classificationId: classificationId ? Number(classificationId) : null,
          brandId: brandId ? Number(brandId) : null,
          country,
          search: searchTerm,
          minPrice,
          maxPrice,
          priceCurrency: filterCurrency,
          page: 1,
          pageSize: 50,
        });
        if (cancelled) return;
        setProducts(res.results);
        setCardPage(0);
        setSourceProductId((prev) =>
          prev && res.results.some((p) => p.id === prev)
            ? prev
            : (res.results[0]?.id ?? null)
        );
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load products."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [
    categoryId,
    classificationId,
    brandId,
    country,
    minPrice,
    maxPrice,
    filterCurrency,
    searchTerm,
    refreshKey,
    localDocRefresh,
    onAuthExpired,
  ]);

  const sourceProduct = useMemo(
    () => products.find((p) => p.id === sourceProductId) || products[0] || null,
    [products, sourceProductId]
  );

  const totalPages = Math.max(1, Math.ceil(products.length / CARDS_PER_PAGE));
  const visibleProducts = products.slice(
    cardPage * CARDS_PER_PAGE,
    cardPage * CARDS_PER_PAGE + CARDS_PER_PAGE
  );

  // Requirement rows derived from the reference (source) product
  const requirementRows: RequirementRow[] = useMemo(() => {
    if (!sourceProduct) return [];

    const specNames = Array.from(
      new Set(
        products.flatMap((p) => p.specifications.map((s) => s.attribute_name))
      )
    );

    const baseRows: RequirementRow[] = [
      {
        key: "manufacturer",
        label: "Manufacturer",
        sourceValue: sourceProduct.manufacturer_name || "Any",
        getProductValue: (p) => p.manufacturer_name || "Not Provided",
        isMatch: (p) =>
          !sourceProduct.manufacturer_name ||
          p.manufacturer_name === sourceProduct.manufacturer_name,
      },
      {
        key: "category",
        label: "Category",
        sourceValue: sourceProduct.category_name,
        getProductValue: (p) => p.category_name,
        isMatch: (p) => p.category_name === sourceProduct.category_name,
      },
      {
        key: "classification",
        label: "Classification",
        sourceValue: sourceProduct.classification_name || "Any",
        getProductValue: (p) => p.classification_name || "Not Provided",
        isMatch: (p) =>
          !sourceProduct.classification_name ||
          p.classification_name === sourceProduct.classification_name,
      },
      {
        key: "certificates",
        label: "Certificates",
        sourceValue: getCertNames(sourceProduct),
        getProductValue: (p) => getCertNames(p),
        isMatch: (p) => {
          const owned = new Set(
            p.certificates.map((c) => c.certificate_name.toLowerCase())
          );
          return sourceProduct.certificates.every((req) =>
            owned.has(req.certificate_name.toLowerCase())
          );
        },
      },
    ];

    const specRows: RequirementRow[] = specNames.map((name) => {
      const srcVal = getSpecValue(sourceProduct, name);
      return {
        key: `spec-${name}`,
        label: name,
        sourceValue: srcVal,
        getProductValue: (p) => getSpecValue(p, name),
        isMatch: (p) => {
          const val = getSpecValue(p, name);
          return srcVal === "Not Provided"
            ? val !== "Not Provided"
            : val.toLowerCase() === srcVal.toLowerCase();
        },
      };
    });

    return [...baseRows, ...specRows];
  }, [sourceProduct, products]);

  function getMatchPercent(product: Product): number {
    if (requirementRows.length === 0) return 100;
    const passed = requirementRows.filter((row) => row.isMatch(product)).length;
    return Math.round((passed / requirementRows.length) * 100);
  }

  function matchTone(percent: number) {
    if (percent >= 80) return { bar: "bg-forest", text: "text-forest" };
    if (percent >= 50) return { bar: "bg-gold", text: "text-gold-dark" };
    return { bar: "bg-burgundy", text: "text-burgundy" };
  }

  function resetAllFilters() {
    setCategoryId("");
    setClassificationId("");
    setBrandId("");
    setCountry("");
    setMinPrice("");
    setMaxPrice("");
    setFilterCurrency("USD");
    setSearchInput("");
    setSearchTerm("");
  }

  async function handleQuickDocUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!docTargetProduct || !uploadFile) return;
    setUploadingDoc(true);
    setError(null);
    try {
      const fallback = uploadFile.name.replace(/\.[^/.]+$/, "");
      await uploadProductDocument({
        productId: docTargetProduct.id,
        title: uploadTitle.trim() || fallback || uploadFile.name,
        documentType: uploadType,
        file: uploadFile,
      });
      setUploadTitle("");
      setUploadFile(null);
      setDocTargetProduct(null);
      setLocalDocRefresh((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to upload document."
      );
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleDeleteDoc(docId: number) {
    try {
      await deleteProductDocument(docId);
      setLocalDocRefresh((k) => k + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove document."
      );
    }
  }

  const activeFilterCount = [
    categoryId,
    classificationId,
    brandId,
    country,
    minPrice,
    maxPrice,
  ].filter(Boolean).length;

  const priceStats = useMemo(
    () =>
      computePriceSpread(
        products.map((p) => ({ amount: p.unit_price, currency: p.currency }))
      ),
    [products]
  );

  const selectedIds = new Set(selectedProducts.map((p) => p.id));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Product Comparison</p>
          <h1 className="page-title mt-1.5 sm:mt-2">Select Products</h1>
          <p className="mt-2 max-w-xl text-sm text-ink-soft">
            Choose a reference product, review how others measure against it,
            and select two or more to compare in detail.
          </p>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:self-start lg:self-auto">
          {/* Currency Display Switcher */}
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

          <button
            type="button"
            disabled={selectedProducts.length < 2}
            onClick={onRunComparison}
            className="btn-primary w-full sm:w-auto"
          >
            Compare Selected ({selectedProducts.length})
          </button>
        </div>
      </div>

      {/* Filters: Search + collapsible drawer on mobile (<sm), full grid on sm+ */}
      <div className="border-y border-line py-3.5 sm:py-4 space-y-3">
        <div className="flex gap-2 sm:hidden">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search SKU, name, brand…"
              className="input !pl-9"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className="btn-outline shrink-0 !px-3"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
        </div>

        <div
          className={`${
            showMobileFilters ? "grid" : "hidden sm:grid"
          } grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6`}
        >
          <div className="relative hidden sm:block lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by SKU, name, brand or manufacturer"
              className="input !pl-9"
            />
          </div>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="input"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={classificationId}
            onChange={(e) => setClassificationId(e.target.value)}
            className="input"
          >
            <option value="">All classifications</option>
            {classifications.map((cl) => (
              <option key={cl.id} value={cl.id}>
                {cl.name}
              </option>
            ))}
          </select>
          <select
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
            className="input"
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country"
              className="input"
            />
          </div>

          {/* Second Filter Row: Unit Price Min / Max + Currency */}
          <div className="flex flex-col gap-2.5 sm:col-span-2 lg:col-span-6 sm:flex-row sm:items-center">
            <span className="eyebrow shrink-0">Unit price range</span>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
              <select
                aria-label="Filter currency"
                value={filterCurrency}
                onChange={(e) =>
                  setFilterCurrency(e.target.value as "USD" | "AED")
                }
                className="input sm:!w-24"
              >
                <option value="USD">USD</option>
                <option value="AED">AED</option>
              </select>
              <input
                type="number"
                step="0.01"
                min={0}
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder={`Min (${filterCurrency})`}
                className="input sm:!w-36"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder={`Max (${filterCurrency})`}
                className="input sm:!w-36"
              />
            </div>
            <span className="text-[11px] text-muted sm:ml-2">
              Rate: 1 USD = {USD_TO_AED_RATE} AED
            </span>
            {(activeFilterCount > 0 || searchInput) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="btn-outline sm:ml-auto shrink-0 !px-3"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unit Price Min / Max / Spread (Max - Min) Summary Bar */}
      {priceStats && !loading && (
        <div className="card grid grid-cols-1 divide-y divide-line bg-parchment/45 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3 sm:px-5">
            <p className="eyebrow">Minimum price</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              USD {formatAmount(priceStats.minUsd)}
            </p>
            <p className="text-xs text-muted">
              AED {formatAmount(priceStats.minAed)}
            </p>
          </div>
          <div className="px-4 py-3 sm:px-5">
            <p className="eyebrow">Maximum price</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              USD {formatAmount(priceStats.maxUsd)}
            </p>
            <p className="text-xs text-muted">
              AED {formatAmount(priceStats.maxAed)}
            </p>
          </div>
          <div className="px-4 py-3 sm:px-5">
            <p className="eyebrow !text-gold-dark">Max − Min difference</p>
            <p className="mt-1 text-sm font-semibold text-gold-dark">
              USD {formatAmount(priceStats.spreadUsd)}
            </p>
            <p className="text-xs text-ink-soft">
              AED {formatAmount(priceStats.spreadAed)}
            </p>
          </div>
          <div className="px-4 py-3 sm:px-5">
            <p className="eyebrow">Conversion rate</p>
            <p className="mt-1 text-sm font-serif text-ink">
              1 USD = {USD_TO_AED_RATE} AED
            </p>
            <p className="text-xs text-muted">
              Across {priceStats.count} priced product{priceStats.count === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-sm border border-burgundy/30 bg-burgundy-soft p-4 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Quick Attach General Document Modal */}
      {docTargetProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <form
            onSubmit={handleQuickDocUpload}
            className="card w-full max-w-md p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow !text-gold-dark">Attach Document</p>
                <h3 className="section-title mt-1">
                  {docTargetProduct.sku} — {docTargetProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDocTargetProduct(null)}
                className="cursor-pointer p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="field-label">Document type</label>
              <select
                value={uploadType}
                onChange={(e) =>
                  setUploadType(e.target.value as ProductDocumentType)
                }
                className="input"
              >
                <option value="datasheet">Technical Datasheet</option>
                <option value="drawing">Technical Drawing</option>
                <option value="brochure">Catalog / Brochure</option>
                <option value="manual">User / Installation Manual</option>
                <option value="sds">Safety Data Sheet (SDS)</option>
                <option value="other">Other Document</option>
              </select>
            </div>

            <div>
              <label className="field-label">Document title</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. GV-001 Technical Datasheet"
                className="input"
              />
            </div>

            <div>
              <label className="field-label">File *</label>
              <input
                type="file"
                required
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setUploadFile(f);
                  if (f && !uploadTitle.trim()) {
                    setUploadTitle(f.name.replace(/\.[^/.]+$/, ""));
                  }
                }}
                className="input !py-1.5 !text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDocTargetProduct(null)}
                className="btn-outline"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingDoc || !uploadFile}
                className="btn-primary"
              >
                {uploadingDoc ? "Uploading…" : "Upload"}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="card p-12 sm:p-16 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">Loading products…</p>
        </div>
      ) : !sourceProduct ? (
        <div className="card p-12 sm:p-16 text-center">
          <p className="section-title">No products found</p>
          <p className="mt-2 text-sm text-muted">
            Adjust the filters above or add a new product.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Shared Reference Selector & Pagination Bar */}
          <div className="card flex flex-col gap-3 bg-parchment/60 px-4 py-3.5 sm:px-6 sm:py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3 min-w-0">
              <span className="eyebrow shrink-0">Reference product</span>
              <select
                aria-label="Reference product"
                value={sourceProduct.id}
                onChange={(e) => setSourceProductId(Number(e.target.value))}
                className="input w-full sm:!w-auto !py-1.5 font-mono !text-xs truncate"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 border-t border-line pt-2.5 sm:border-0 sm:pt-0">
              <span className="text-xs text-muted">
                {products.length} results · page {cardPage + 1} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={cardPage === 0}
                  onClick={() => setCardPage((p) => Math.max(0, p - 1))}
                  className="btn-outline !min-h-8 !px-2.5 !py-1.5"
                  aria-label="Previous"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={cardPage >= totalPages - 1}
                  onClick={() =>
                    setCardPage((p) => Math.min(totalPages - 1, p + 1))
                  }
                  className="btn-outline !min-h-8 !px-2.5 !py-1.5"
                  aria-label="Next"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* ===================================================================
              Mobile & Tablet Stacked Cards (< lg)
             =================================================================== */}
          <div className="space-y-4 lg:hidden">
            {/* Reference Summary Card */}
            <div className="card border-gold/40 bg-parchment/50 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="eyebrow !text-gold-dark">
                  Active Reference · {sourceProduct.sku}
                </span>
                <span className="text-xs font-semibold text-ink">
                  {formatPrice(sourceProduct, currencyMode)}
                </span>
              </div>
              <p className="mt-1 font-serif text-base text-ink">
                {sourceProduct.name}
              </p>
              <p className="mt-1 text-xs text-ink-soft">
                {sourceProduct.brand_name || "—"} ·{" "}
                {sourceProduct.manufacturer_name || "—"} ·{" "}
                {sourceProduct.country_of_origin || "—"}
              </p>
            </div>

            {/* Candidate Product Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {visibleProducts.map((product) => {
                const isSelected = selectedIds.has(product.id);
                const percent = getMatchPercent(product);
                const tone = matchTone(percent);
                const isSource = product.id === sourceProduct.id;
                const isExpanded = expandedCardId === product.id;

                return (
                  <div
                    key={product.id}
                    className={`card p-4 transition-colors ${
                      isSelected ? "border-gold bg-gold-soft/45" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-semibold ${tone.text}`}>
                        {percent}% match
                      </span>
                      {isSource && <span className="tag">Reference</span>}
                    </div>
                    <div className="mt-2 h-0.5 w-full bg-line">
                      <div
                        className={`h-0.5 ${tone.bar}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>

                    <p className="mt-3 font-mono text-xs text-muted">
                      {product.sku}
                    </p>
                    <p className="mt-0.5 font-serif text-base leading-snug text-ink">
                      {product.name}
                    </p>

                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-y border-line py-3 text-xs">
                      <div>
                        <dt className="text-muted">Brand</dt>
                        <dd className="truncate font-medium text-ink">
                          {product.brand_name || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Origin</dt>
                        <dd className="font-medium text-ink">
                          {product.country_of_origin || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Contact</dt>
                        <dd className="truncate font-medium text-ink">
                          {product.contact_name || "—"}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted">Unit Price</dt>
                        <dd className="font-semibold text-ink">
                          {formatPrice(product, currencyMode)}
                        </dd>
                      </div>
                    </dl>

                    {/* Attached General Documents */}
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="eyebrow">
                          Documents ({product.documents?.length ?? 0})
                        </span>
                        <button
                          type="button"
                          onClick={() => setDocTargetProduct(product)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-gold-dark hover:text-ink"
                        >
                          <Plus className="h-3 w-3" />
                          Attach
                        </button>
                      </div>
                      {product.documents && product.documents.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {product.documents.map((doc) => (
                            <span
                              key={doc.id}
                              className="inline-flex items-center gap-1 rounded-sm border border-line bg-parchment/70 px-2 py-0.5 text-[11px] text-ink-soft"
                            >
                              <a
                                href={getProductDocumentDownloadUrl(doc.id)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 hover:text-gold-dark hover:underline truncate max-w-[160px]"
                                title={`${doc.title} (${doc.document_type_display})`}
                              >
                                <Paperclip className="h-3 w-3 shrink-0 text-gold-dark" />
                                <span className="truncate">{doc.title}</span>
                              </a>
                              <button
                                type="button"
                                aria-label={`Delete ${doc.title}`}
                                onClick={() => handleDeleteDoc(doc.id)}
                                className="cursor-pointer text-muted hover:text-burgundy ml-0.5"
                              >
                                <Trash2 className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Expandable Requirement Checklist */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCardId(isExpanded ? null : product.id)
                      }
                      className="mt-3 flex w-full cursor-pointer items-center justify-between py-1 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft"
                    >
                      <span>
                        Requirements ({requirementRows.length})
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-muted" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-muted" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 divide-y divide-line/70 rounded-sm border border-line bg-paper px-3 py-1">
                        {requirementRows.map((row) => {
                          const matched = row.isMatch(product);
                          const value = row.getProductValue(product);
                          return (
                            <div
                              key={row.key}
                              className="flex items-center justify-between gap-2 py-2 text-xs"
                            >
                              <span className="text-muted">{row.label}</span>
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {matched ? (
                                  <Check
                                    className="h-3.5 w-3.5 shrink-0 text-forest"
                                    strokeWidth={2.5}
                                  />
                                ) : (
                                  <X
                                    className="h-3.5 w-3.5 shrink-0 text-burgundy"
                                    strokeWidth={2.5}
                                  />
                                )}
                                <span
                                  className={`truncate max-w-[150px] ${
                                    matched ? "text-ink" : "text-burgundy"
                                  }`}
                                >
                                  {value}
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="mt-4 flex gap-2">
                      {!isSource && !isSelected && (
                        <button
                          type="button"
                          onClick={() => setSourceProductId(product.id)}
                          className="btn-outline flex-1 !px-2 !text-[10px]"
                        >
                          Set reference
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleProduct(product)}
                        className={`flex-1 !px-3 !text-[10px] ${
                          isSelected ? "btn-gold" : "btn-primary"
                        }`}
                      >
                        {isSelected ? "Selected" : "Select"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ===================================================================
              Desktop Multi-Column Table (lg+)
             =================================================================== */}
          <div className="card hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] table-fixed border-collapse">
                <colgroup>
                  <col className="w-[280px]" />
                  {visibleProducts.map((p) => (
                    <col key={p.id} />
                  ))}
                </colgroup>

                <thead>
                  <tr className="align-top">
                    <th className="border-r border-line bg-ivory/60 p-6 text-left font-normal">
                      <p className="eyebrow !text-gold">Reference</p>
                      <p className="mt-3 font-mono text-xs text-muted">
                        {sourceProduct.sku}
                      </p>
                      <p className="mt-1 font-serif text-lg leading-snug text-ink">
                        {sourceProduct.name}
                      </p>
                      <dl className="mt-5 space-y-2 text-xs">
                        {[
                          ["Brand", sourceProduct.brand_name || "—"],
                          [
                            "Manufacturer",
                            sourceProduct.manufacturer_name || "—",
                          ],
                          ["Origin", sourceProduct.country_of_origin || "—"],
                          ["Price", formatPrice(sourceProduct, currencyMode)],
                        ].map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3">
                            <dt className="text-muted">{k}</dt>
                            <dd className="truncate text-right text-ink">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </th>

                    {visibleProducts.map((product) => {
                      const isSelected = selectedIds.has(product.id);
                      const percent = getMatchPercent(product);
                      const tone = matchTone(percent);
                      const isSource = product.id === sourceProduct.id;

                      return (
                        <th
                          key={product.id}
                          className={`border-r border-line p-5 text-left font-normal transition-colors last:border-r-0 ${
                            isSelected ? "bg-gold-soft/60" : "bg-paper"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-semibold ${tone.text}`}
                            >
                              {percent}% match
                            </span>
                            {isSource && <span className="tag">Reference</span>}
                          </div>
                          <div className="mt-2 h-0.5 w-full bg-line">
                            <div
                              className={`h-0.5 ${tone.bar}`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>

                          <p className="mt-4 font-mono text-xs text-muted">
                            {product.sku}
                          </p>
                          <p className="mt-1 line-clamp-2 min-h-[2.75rem] font-serif text-base leading-snug text-ink">
                            {product.name}
                          </p>

                          <dl className="mt-4 space-y-1.5 text-xs">
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Brand</dt>
                              <dd className="truncate text-ink">
                                {product.brand_name || "—"}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Origin</dt>
                              <dd className="text-ink">
                                {product.country_of_origin || "—"}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Contact</dt>
                              <dd className="truncate text-ink">
                                {product.contact_name || "—"}
                              </dd>
                            </div>
                            <div className="pt-1 border-t border-line/60">
                              <dt className="text-muted">Unit Price</dt>
                              <dd className="mt-0.5 font-semibold text-ink">
                                {formatPrice(product, currencyMode)}
                              </dd>
                            </div>
                          </dl>

                          {/* Attached General Documents (Desktop Card) */}
                          <div className="mt-3 pt-2.5 border-t border-line/60 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                                Docs ({product.documents?.length ?? 0})
                              </span>
                              <button
                                type="button"
                                onClick={() => setDocTargetProduct(product)}
                                className="inline-flex cursor-pointer items-center gap-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-gold-dark hover:text-ink"
                              >
                                <Plus className="h-2.5 w-2.5" />
                                Attach
                              </button>
                            </div>
                            {product.documents &&
                              product.documents.length > 0 && (
                                <div className="space-y-1">
                                  {product.documents.map((doc) => (
                                    <div
                                      key={doc.id}
                                      className="flex items-center justify-between gap-1 rounded-sm border border-line bg-parchment/60 px-2 py-1 text-[11px]"
                                    >
                                      <a
                                        href={getProductDocumentDownloadUrl(
                                          doc.id
                                        )}
                                        target="_blank"
                                        rel="noreferrer"
                                        title={`${doc.title} (${doc.document_type_display})`}
                                        className="inline-flex items-center gap-1 text-ink-soft hover:text-gold-dark hover:underline min-w-0"
                                      >
                                        <Paperclip className="h-2.5 w-2.5 shrink-0 text-gold-dark" />
                                        <span className="truncate">
                                          {doc.title}
                                        </span>
                                      </a>
                                      <button
                                        type="button"
                                        aria-label={`Delete ${doc.title}`}
                                        onClick={() => handleDeleteDoc(doc.id)}
                                        className="cursor-pointer text-muted hover:text-burgundy shrink-0"
                                      >
                                        <Trash2 className="h-2.5 w-2.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>

                          <div className="mt-5 flex gap-2">
                            {!isSource && !isSelected && (
                              <button
                                type="button"
                                onClick={() => setSourceProductId(product.id)}
                                className="btn-outline flex-1 !px-2 !text-[10px]"
                              >
                                Set reference
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleProduct(product)}
                              className={`flex-1 !px-2 !text-[10px] ${
                                isSelected ? "btn-gold" : "btn-primary"
                              }`}
                            >
                              {isSelected ? "Selected" : "Select"}
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody>
                  <tr className="border-y border-line bg-parchment/60">
                    <td className="border-r border-line px-6 py-2.5">
                      <span className="eyebrow">Requirements</span>
                    </td>
                    {visibleProducts.map((p) => (
                      <td
                        key={p.id}
                        className="border-r border-line px-5 py-2.5 last:border-r-0"
                      />
                    ))}
                  </tr>

                  {requirementRows.map((row) => (
                    <tr
                      key={row.key}
                      className="border-b border-line last:border-b-0"
                    >
                      <td className="border-r border-line px-6 py-3.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-sm text-ink">{row.label}</span>
                          <span
                            title={row.sourceValue}
                            className="truncate text-xs text-muted"
                          >
                            {row.sourceValue}
                          </span>
                        </div>
                      </td>

                      {visibleProducts.map((product) => {
                        const matched = row.isMatch(product);
                        const value = row.getProductValue(product);
                        return (
                          <td
                            key={product.id}
                            title={`${row.label}: ${value}`}
                            className={`border-r border-line px-5 py-3.5 last:border-r-0 ${
                              selectedIds.has(product.id)
                                ? "bg-gold-soft/30"
                                : ""
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              {matched ? (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-forest"
                                  strokeWidth={2.5}
                                />
                              ) : (
                                <X
                                  className="h-3.5 w-3.5 shrink-0 text-burgundy"
                                  strokeWidth={2.5}
                                />
                              )}
                              <span
                                className={`truncate text-xs ${
                                  matched ? "text-ink-soft" : "text-burgundy"
                                }`}
                              >
                                {value}
                              </span>
                            </div>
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
      )}
    </div>
  );
}
