"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { ApiError, filterSupplierOffers } from "@/lib/api";
import { formatDualPrice, type CurrencyDisplayMode } from "@/lib/currency";
import type {
  Brand,
  OfferSortBy,
  ProductCategory,
  ProductClassification,
  StockAvailability,
  SupplierOfferItem,
  SupplierType,
} from "@/types/api";

interface SupplierOffersPanelProps {
  categories: ProductCategory[];
  classifications: ProductClassification[];
  brands: Brand[];
  onAuthExpired: () => void;
}

const STOCK_LABELS: Record<StockAvailability, { label: string; tone: string }> =
  {
    in_stock: {
      label: "In Stock",
      tone: "border-forest/30 bg-forest-soft text-forest",
    },
    limited: {
      label: "Limited",
      tone: "border-gold/40 bg-gold-soft text-gold-dark",
    },
    out_of_stock: {
      label: "Out of Stock",
      tone: "border-burgundy/30 bg-burgundy-soft text-burgundy",
    },
    unknown: {
      label: "Unknown",
      tone: "border-line bg-parchment text-ink-soft",
    },
  };

export function SupplierOffersPanel({
  categories,
  classifications,
  brands,
  onAuthExpired,
}: SupplierOffersPanelProps) {
  const [categoryId, setCategoryId] = useState("");
  const [classificationId, setClassificationId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [supplierType, setSupplierType] = useState<SupplierType | "">("");
  const [stock, setStock] = useState<StockAvailability | "">("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sortBy, setSortBy] = useState<OfferSortBy>("unit_price");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [currencyMode, setCurrencyMode] =
    useState<CurrencyDisplayMode>("BOTH");

  const [offers, setOffers] = useState<SupplierOfferItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    async function fetchOffers() {
      setLoading(true);
      setError(null);
      try {
        const res = await filterSupplierOffers(
          {
            category_id: categoryId ? Number(categoryId) : null,
            classification_id: classificationId
              ? Number(classificationId)
              : null,
            brand_id: brandId ? Number(brandId) : null,
            supplier_type: supplierType,
            stock_availability: stock,
            min_price: minPrice.trim() || null,
            max_price: maxPrice.trim() || null,
            search: searchTerm,
            sort_by: sortBy,
          },
          page,
          20
        );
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
    fetchOffers();
    return () => {
      cancelled = true;
    };
  }, [
    categoryId,
    classificationId,
    brandId,
    supplierType,
    stock,
    minPrice,
    maxPrice,
    searchTerm,
    sortBy,
    page,
    onAuthExpired,
  ]);

  function handleReset() {
    setCategoryId("");
    setClassificationId("");
    setBrandId("");
    setSupplierType("");
    setStock("");
    setMinPrice("");
    setMaxPrice("");
    setSearchInput("");
    setSearchTerm("");
    setSortBy("unit_price");
    setPage(1);
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Commercial Quotations</p>
          <h1 className="page-title mt-1.5 sm:mt-2">Supplier Offers</h1>
          <p className="mt-2 max-w-xl text-sm text-ink-soft">
            Active OEM and distributor commercial offers with MOQ, delivery lead
            times, stock availability and certificate compliance.
          </p>
        </div>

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
      </div>

      {/* Filters */}
      <div className="border-y border-line py-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search SKU, product, supplier, model…"
              className="input !pl-9"
            />
          </div>

          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setClassificationId(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setBrandId(e.target.value);
              setPage(1);
            }}
            className="input"
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as OfferSortBy);
              setPage(1);
            }}
            className="input"
          >
            <option value="unit_price">Price: Low → High</option>
            <option value="-unit_price">Price: High → Low</option>
            <option value="delivery_days">Delivery: Fastest</option>
            <option value="-delivery_days">Delivery: Longest</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <select
            value={supplierType}
            onChange={(e) => {
              setSupplierType(e.target.value as SupplierType | "");
              setPage(1);
            }}
            className="input"
          >
            <option value="">All supplier types</option>
            <option value="oem">OEM / Manufacturer</option>
            <option value="distributor">Distributor</option>
          </select>

          <select
            value={stock}
            onChange={(e) => {
              setStock(e.target.value as StockAvailability | "");
              setPage(1);
            }}
            className="input"
          >
            <option value="">Any stock status</option>
            <option value="in_stock">In Stock</option>
            <option value="limited">Limited</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>

          <input
            type="number"
            step="0.01"
            min={0}
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Min price"
            className="input"
          />

          <input
            type="number"
            step="0.01"
            min={0}
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Max price"
            className="input"
          />

          <button
            type="button"
            onClick={handleReset}
            className="btn-outline col-span-2 sm:col-span-1"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-sm border border-burgundy/30 bg-burgundy-soft p-4 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="card p-14 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">Loading supplier offers…</p>
        </div>
      ) : offers.length === 0 ? (
        <div className="card px-6 py-16 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No matching supplier offers</h3>
          <p className="mt-2 text-sm text-ink-soft">
            Try resetting or widening your price and stock filters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {offers.map((offer) => {
              const badge =
                STOCK_LABELS[offer.stock_availability] || STOCK_LABELS.unknown;
              return (
                <div
                  key={offer.id}
                  className="card p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-muted">
                          {offer.product_sku}
                        </span>
                        <span className="tag">{offer.supplier_type}</span>
                        <span
                          className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${badge.tone}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-muted">
                        Offer #{offer.id}
                      </span>
                    </div>

                    <h3 className="mt-2 font-serif text-lg text-ink">
                      {offer.product_name}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      Supplier: <strong>{offer.supplier_name}</strong>
                      {offer.model_number ? ` · Model ${offer.model_number}` : ""}
                      {offer.country ? ` · ${offer.country}` : ""}
                    </p>

                    <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
                      <div>
                        <dt className="text-muted">MOQ</dt>
                        <dd className="text-ink">
                          {offer.minimum_order_quantity} {offer.unit_of_measure}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Delivery</dt>
                        <dd className="text-ink">
                          {offer.delivery_days !== null
                            ? `${offer.delivery_days} days`
                            : "Not Provided"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Warranty</dt>
                        <dd className="text-ink">
                          {offer.warranty_period || "Not Provided"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Valid Until</dt>
                        <dd className="text-ink">
                          {offer.valid_until || "Open"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3">
                    <span className="text-xs text-muted truncate max-w-[60%]">
                      {offer.certificates_summary}
                    </span>
                    <span className="text-sm font-semibold text-gold-dark">
                      {formatDualPrice(
                        offer.unit_price,
                        offer.currency,
                        currencyMode
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-muted">
              Showing {offers.length} of {totalCount} offers · Page {page}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-outline !px-2.5 !py-1.5"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="btn-outline !px-2.5 !py-1.5"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

