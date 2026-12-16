"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  PackageCheck,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import {
  ApiError,
  fetchCategoryFilterAttributes,
  fetchProducts,
  filterOffers,
} from "@/lib/api";
import type {
  CertificationStatus,
  OfferFilterRequest,
  OfferSortBy,
  Product,
  ProductCategory,
  SpecificationAttribute,
  StockAvailability,
  SupplierOfferItem,
  SupplierType,
} from "@/types/api";

interface OffersPanelProps {
  categories: ProductCategory[];
  initialCategoryId?: number | null;
  initialProductId?: number | null;
  selectedOffers: SupplierOfferItem[];
  onToggleOffer: (offer: SupplierOfferItem) => void;
  onAuthExpired: () => void;
}

const STOCK_BADGE: Record<
  StockAvailability,
  { label: string; className: string }
> = {
  in_stock: {
    label: "In Stock",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  limited: {
    label: "Limited",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  out_of_stock: {
    label: "Out of Stock",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  unknown: {
    label: "Unknown",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export function OffersPanel({
  categories,
  initialCategoryId = null,
  initialProductId = null,
  selectedOffers,
  onToggleOffer,
  onAuthExpired,
}: OffersPanelProps) {
  // Filter state
  const [categoryId, setCategoryId] = useState<string>(
    initialCategoryId ? String(initialCategoryId) : ""
  );
  const [productId, setProductId] = useState<string>(
    initialProductId ? String(initialProductId) : ""
  );
  const [search, setSearch] = useState("");
  const [currency, setCurrency] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxMoq, setMaxMoq] = useState("");
  const [maxDeliveryDays, setMaxDeliveryDays] = useState("");
  const [stockAvailability, setStockAvailability] = useState<
    StockAvailability | ""
  >("");
  const [supplierType, setSupplierType] = useState<SupplierType | "">("");
  const [country, setCountry] = useState("");
  const [certificationStatus, setCertificationStatus] = useState<
    CertificationStatus | ""
  >("");
  const [accreditationTypeId, setAccreditationTypeId] = useState("");
  const [mandatoryOnly, setMandatoryOnly] = useState(false);
  const [sortBy, setSortBy] = useState<OfferSortBy>("unit_price");
  const [specValues, setSpecValues] = useState<Record<number, string>>({});

  // Auxiliary dropdown data
  const [categoryProducts, setCategoryProducts] = useState<Product[]>([]);
  const [specAttributes, setSpecAttributes] = useState<
    SpecificationAttribute[]
  >([]);
  const [loadingSpecs, setLoadingSpecs] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Results state
  const [offers, setOffers] = useState<SupplierOfferItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load products & dynamic filter attributes when category changes
  useEffect(() => {
    let cancelled = false;
    async function loadCategoryMeta() {
      const catNum = categoryId ? Number(categoryId) : null;

      try {
        const prodRes = await fetchProducts({
          categoryId: catNum,
          pageSize: 100,
        });
        if (!cancelled) setCategoryProducts(prodRes.results);
      } catch {
        if (!cancelled) setCategoryProducts([]);
      }

      if (catNum) {
        if (!cancelled) setLoadingSpecs(true);
        try {
          const attrs = await fetchCategoryFilterAttributes(catNum);
          if (!cancelled) setSpecAttributes(attrs);
        } catch {
          if (!cancelled) setSpecAttributes([]);
        } finally {
          if (!cancelled) setLoadingSpecs(false);
        }
      } else {
        if (!cancelled) setSpecAttributes([]);
      }
    }
    loadCategoryMeta();
    return () => {
      cancelled = true;
    };
  }, [categoryId]);

  const buildPayload = useCallback((): OfferFilterRequest => {
    const payload: OfferFilterRequest = { sort_by: sortBy };
    if (categoryId) payload.category_id = Number(categoryId);
    if (productId) payload.product_id = Number(productId);
    if (search.trim()) payload.search = search.trim();
    if (currency.trim()) payload.currency = currency.trim().toUpperCase();
    if (minPrice.trim()) payload.min_price = minPrice.trim();
    if (maxPrice.trim()) payload.max_price = maxPrice.trim();
    if (maxMoq.trim()) payload.max_moq = Number(maxMoq);
    if (maxDeliveryDays.trim())
      payload.max_delivery_days = Number(maxDeliveryDays);
    if (stockAvailability) payload.stock_availability = stockAvailability;
    if (supplierType) payload.supplier_type = supplierType;
    if (country.trim()) payload.country = country.trim();
    if (certificationStatus) payload.certification_status = certificationStatus;
    if (accreditationTypeId.trim())
      payload.accreditation_type_id = Number(accreditationTypeId);
    if (mandatoryOnly) payload.mandatory_only = true;

    const specs: Record<string, string[]> = {};
    for (const [attrId, rawVal] of Object.entries(specValues)) {
      const parts = rawVal
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        specs[attrId] = parts;
      }
    }
    if (Object.keys(specs).length > 0) {
      payload.specifications = specs;
    }

    return payload;
  }, [
    sortBy,
    categoryId,
    productId,
    search,
    currency,
    minPrice,
    maxPrice,
    maxMoq,
    maxDeliveryDays,
    stockAvailability,
    supplierType,
    country,
    certificationStatus,
    accreditationTypeId,
    mandatoryOnly,
    specValues,
  ]);

  const loadOffers = useCallback(
    async (targetPage: number, customPayload?: OfferFilterRequest) => {
      setLoading(true);
      setError(null);
      try {
        const res = await filterOffers(
          customPayload ?? buildPayload(),
          targetPage,
          20
        );
        setOffers(res.results);
        setTotalCount(res.count);
        setHasNext(Boolean(res.next));
        setHasPrev(Boolean(res.previous));
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load supplier offers."
        );
      } finally {
        setLoading(false);
      }
    },
    [buildPayload, onAuthExpired]
  );

  // Initial load & when sort/page/category/product changes
  useEffect(() => {
    let cancelled = false;
    async function fetchPage() {
      setLoading(true);
      setError(null);
      try {
        const res = await filterOffers(buildPayload(), page, 20);
        if (!cancelled) {
          setOffers(res.results);
          setTotalCount(res.count);
          setHasNext(Boolean(res.next));
          setHasPrev(Boolean(res.previous));
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load supplier offers."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchPage();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, sortBy, categoryId, productId]);

  function handleApplyFilters(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    loadOffers(1);
  }

  function handleResetFilters() {
    setCategoryId("");
    setProductId("");
    setSearch("");
    setCurrency("");
    setMinPrice("");
    setMaxPrice("");
    setMaxMoq("");
    setMaxDeliveryDays("");
    setStockAvailability("");
    setSupplierType("");
    setCountry("");
    setCertificationStatus("");
    setAccreditationTypeId("");
    setMandatoryOnly(false);
    setSpecValues({});
    setSortBy("unit_price");
    setPage(1);
    loadOffers(1, { sort_by: "unit_price" });
  }

  const selectedIds = new Set(selectedOffers.map((o) => o.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Mobile filter toggle */}
      <div className="lg:hidden flex items-center justify-between">
        <button
          type="button"
          onClick={() => setShowMobileFilters((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {showMobileFilters ? "Hide Filters" : "Show Filters"}
        </button>
      </div>

      {/* Filter Sidebar */}
      <aside
        className={`lg:col-span-4 xl:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs ${
          showMobileFilters ? "block" : "hidden lg:block"
        }`}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Filter Offers
            </h3>
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <form onSubmit={handleApplyFilters} className="space-y-4">
          {/* Search */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Product, code, model..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8.5 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Category
            </label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setProductId("");
                setSpecValues({});
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Product */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Product
            </label>
            <select
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">All Products</option>
              {categoryProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.product_code} — {p.product_name}
                </option>
              ))}
            </select>
          </div>

          {/* Price Range & Currency */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Min Price
              </label>
              <input
                type="number"
                step="0.01"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Max Price
              </label>
              <input
                type="number"
                step="0.01"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Any"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Currency
              </label>
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                placeholder="USD"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 uppercase focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Country
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. USA"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* MOQ & Delivery */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Max MOQ
              </label>
              <input
                type="number"
                min={1}
                value={maxMoq}
                onChange={(e) => setMaxMoq(e.target.value)}
                placeholder="Any"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Max Delivery (d)
              </label>
              <input
                type="number"
                min={0}
                value={maxDeliveryDays}
                onChange={(e) => setMaxDeliveryDays(e.target.value)}
                placeholder="Any"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Stock & Supplier Type */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Availability
              </label>
              <select
                value={stockAvailability}
                onChange={(e) =>
                  setStockAvailability(e.target.value as StockAvailability | "")
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Any</option>
                <option value="in_stock">In Stock</option>
                <option value="limited">Limited</option>
                <option value="out_of_stock">Out of Stock</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Supplier Type
              </label>
              <select
                value={supplierType}
                onChange={(e) =>
                  setSupplierType(e.target.value as SupplierType | "")
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Any</option>
                <option value="oem">OEM</option>
                <option value="distributor">Distributor</option>
              </select>
            </div>
          </div>

          {/* Accreditations */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
              Accreditations & Compliance
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Cert Status
                </label>
                <select
                  value={certificationStatus}
                  onChange={(e) =>
                    setCertificationStatus(
                      e.target.value as CertificationStatus | ""
                    )
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Any</option>
                  <option value="valid">Valid</option>
                  <option value="pending">Pending</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Accreditation ID
                </label>
                <input
                  type="number"
                  min={1}
                  value={accreditationTypeId}
                  onChange={(e) => setAccreditationTypeId(e.target.value)}
                  placeholder="Optional ID"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mandatoryOnly}
                onChange={(e) => setMandatoryOnly(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Mandatory accreditations only
            </label>
          </div>

          {/* Dynamic Category Specifications */}
          {categoryId && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-semibold text-slate-700">
                Category Specifications
              </p>
              {loadingSpecs ? (
                <p className="text-xs text-slate-400">
                  Loading filter attributes...
                </p>
              ) : specAttributes.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No filterable specs for this category.
                </p>
              ) : (
                specAttributes.map((attr) => (
                  <div key={attr.id}>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {attr.attribute_name}
                      {attr.unit ? ` (${attr.unit})` : ""}
                    </label>
                    <input
                      type="text"
                      value={specValues[attr.id] || ""}
                      onChange={(e) =>
                        setSpecValues((prev) => ({
                          ...prev,
                          [attr.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        attr.data_type === "boolean"
                          ? "true / false"
                          : "Comma-separated values"
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                ))
              )}
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 transition cursor-pointer"
          >
            Apply Filters
          </button>
        </form>
      </aside>

      {/* Offers Results Column */}
      <section className="lg:col-span-8 xl:col-span-9 space-y-4">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Supplier Offers
            </h2>
            <p className="text-xs text-slate-500">
              {loading
                ? "Fetching offers..."
                : `${totalCount} active offer${totalCount === 1 ? "" : "s"} found — select 2 or more to compare`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="sort-offers"
              className="text-xs text-slate-500 shrink-0"
            >
              Sort by:
            </label>
            <select
              id="sort-offers"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as OfferSortBy);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="unit_price">Price: Low to High</option>
              <option value="-unit_price">Price: High to Low</option>
              <option value="delivery_days">Delivery: Fastest</option>
              <option value="-delivery_days">Delivery: Longest</option>
              <option value="id">Offer ID</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-32 rounded-2xl border border-slate-200 bg-white p-5 animate-pulse"
              >
                <div className="h-4 w-1/3 bg-slate-200 rounded mb-3" />
                <div className="h-3 w-1/2 bg-slate-100 rounded mb-2" />
                <div className="h-3 w-1/4 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : offers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <PackageCheck className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">
              No supplier offers match your filters
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try widening your price range or resetting the filters.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {offers.map((offer) => {
              const isSelected = selectedIds.has(offer.id);
              const badge =
                STOCK_BADGE[offer.stock_availability] || STOCK_BADGE.unknown;

              return (
                <div
                  key={offer.id}
                  onClick={() => onToggleOffer(offer)}
                  className={`rounded-2xl border p-5 transition cursor-pointer ${
                    isSelected
                      ? "border-indigo-500 bg-indigo-50/30 ring-2 ring-indigo-500/15"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <button
                        type="button"
                        aria-label={`Select offer ${offer.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleOffer(offer);
                        }}
                        className="mt-0.5 text-indigo-600 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="h-5 w-5" />
                        ) : (
                          <Square className="h-5 w-5 text-slate-300 hover:text-slate-400" />
                        )}
                      </button>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {offer.product_name}
                          </h3>
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                            {offer.supplier_type}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" />
                            {offer.supplier_name}
                          </span>
                          {offer.model_number && (
                            <span className="font-mono text-slate-500">
                              Model: {offer.model_number}
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                          <span>
                            MOQ:{" "}
                            <strong className="text-slate-700">
                              {offer.minimum_order_quantity}{" "}
                              {offer.unit_of_measure}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            Delivery:{" "}
                            <strong className="text-slate-700">
                              {offer.delivery_days !== null
                                ? `${offer.delivery_days} days`
                                : "Not Provided"}
                            </strong>
                          </span>
                          {offer.warranty_period && (
                            <span>
                              Warranty:{" "}
                              <strong className="text-slate-700">
                                {offer.warranty_period}
                              </strong>
                            </span>
                          )}
                          {offer.valid_until && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              Valid until{" "}
                              <strong className="text-slate-700">
                                {offer.valid_until}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0 pl-8 sm:pl-0">
                      <div className="text-lg font-bold text-slate-900">
                        {offer.currency} {offer.unit_price}
                      </div>
                      <div className="text-xs text-slate-500">
                        per {offer.unit_of_measure}
                      </div>
                      <div className="mt-2 text-[11px] font-mono text-slate-400">
                        Offer #{offer.id}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Pagination */}
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500">
                Showing <span className="font-medium">{offers.length}</span> of{" "}
                <span className="font-medium">{totalCount}</span> offers
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="text-xs text-slate-600 px-2">Page {page}</span>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

