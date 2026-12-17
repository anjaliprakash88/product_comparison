"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Scale,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { ApiError, fetchProducts } from "@/lib/api";
import type {
  Brand,
  Product,
  ProductCategory,
  ProductClassification,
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
  isMatch: (p: Product, sourceVal: string) => boolean;
}

function getSpecValue(product: Product, attrName: string): string {
  const found = product.specifications.find(
    (s) => s.attribute_name.toLowerCase() === attrName.toLowerCase()
  );
  if (!found || !found.value_text) return "Not Provided";
  return found.unit ? `${found.value_text} ${found.unit}` : found.value_text;
}

function getCertNames(product: Product): string {
  if (!product.certificates.length) return "Not Provided";
  return product.certificates.map((c) => c.certificate_name).join(", ");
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
  const [categoryId, setCategoryId] = useState<string>("");
  const [classificationId, setClassificationId] = useState<string>("");
  const [brandId, setBrandId] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Source Datasheet product (left column baseline)
  const [sourceProductId, setSourceProductId] = useState<number | null>(null);
  // Horizontal pagination for right-hand Suggested Results (4 cards per page)
  const [cardPage, setCardPage] = useState(0);
  const CARDS_PER_PAGE = 4;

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
          search: searchTerm,
          page: 1,
          pageSize: 50,
        });
        if (!cancelled) {
          setProducts(res.results);
          setCardPage(0);
          if (res.results.length > 0) {
            setSourceProductId((prev) =>
              prev && res.results.some((p) => p.id === prev)
                ? prev
                : res.results[0].id
            );
          } else {
            setSourceProductId(null);
          }
        }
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
    searchTerm,
    refreshKey,
    onAuthExpired,
  ]);

  const sourceProduct = useMemo(
    () => products.find((p) => p.id === sourceProductId) || products[0] || null,
    [products, sourceProductId]
  );

  // Suggested results = all loaded products (so user can compare against source or select any)
  const suggestedProducts = useMemo(() => products, [products]);

  const totalPages = Math.max(
    1,
    Math.ceil(suggestedProducts.length / CARDS_PER_PAGE)
  );
  const visibleSuggested = suggestedProducts.slice(
    cardPage * CARDS_PER_PAGE,
    cardPage * CARDS_PER_PAGE + CARDS_PER_PAGE
  );

  // Build aligned Product Requirements rows from the Source Product
  const requirementRows: RequirementRow[] = useMemo(() => {
    if (!sourceProduct) return [];

    const dynamicSpecNames = Array.from(
      new Set(
        products.flatMap((p) => p.specifications.map((s) => s.attribute_name))
      )
    );

    const baseRows: RequirementRow[] = [
      {
        key: "manufacturer",
        label: "Acceptable Manufacturers",
        sourceValue: sourceProduct.manufacturer_name || "Any",
        getProductValue: (p) => p.manufacturer_name || "Not Provided",
        isMatch: (p, src) =>
          src === "Any" ||
          (p.manufacturer_name || "").toLowerCase() === src.toLowerCase(),
      },
      {
        key: "category",
        label: "Category",
        sourceValue: sourceProduct.category_name,
        getProductValue: (p) => p.category_name,
        isMatch: (p, src) => p.category_name === src,
      },
      {
        key: "classification",
        label: "Classification",
        sourceValue: sourceProduct.classification_name || "Any",
        getProductValue: (p) => p.classification_name || "Not Provided",
        isMatch: (p, src) =>
          src === "Any" || p.classification_name === src,
      },
      {
        key: "certificates",
        label: "Required Certificates",
        sourceValue: getCertNames(sourceProduct),
        getProductValue: (p) => getCertNames(p),
        isMatch: (p) => {
          if (sourceProduct.certificates.length === 0) return true;
          const pSet = new Set(
            p.certificates.map((c) => c.certificate_name.toLowerCase())
          );
          return sourceProduct.certificates.every((req) =>
            pSet.has(req.certificate_name.toLowerCase())
          );
        },
      },
    ];

    const specRows: RequirementRow[] = dynamicSpecNames.map((specName) => {
      const srcVal = getSpecValue(sourceProduct, specName);
      return {
        key: `spec-${specName}`,
        label: specName,
        sourceValue: srcVal,
        getProductValue: (p) => getSpecValue(p, specName),
        isMatch: (p, sVal) => {
          const val = getSpecValue(p, specName);
          if (sVal === "Not Provided") return val !== "Not Provided";
          return val.toLowerCase() === sVal.toLowerCase();
        },
      };
    });

    return [...baseRows, ...specRows];
  }, [sourceProduct, products]);

  // Match score per product for the colored top pill bar (Green / Orange / Red)
  function getMatchScore(product: Product): {
    ratio: number;
    barColor: string;
    label: string;
  } {
    if (requirementRows.length === 0) {
      return { ratio: 1, barColor: "bg-emerald-500", label: "Match" };
    }
    const passed = requirementRows.filter((row) =>
      row.isMatch(product, row.sourceValue)
    ).length;
    const ratio = passed / requirementRows.length;
    if (ratio >= 0.8) {
      return {
        ratio,
        barColor: "bg-emerald-500",
        label: `${Math.round(ratio * 100)}% Match`,
      };
    }
    if (ratio >= 0.5) {
      return {
        ratio,
        barColor: "bg-amber-500",
        label: `${Math.round(ratio * 100)}% Partial`,
      };
    }
    return {
      ratio,
      barColor: "bg-rose-500",
      label: `${Math.round(ratio * 100)}% Low`,
    };
  }

  const selectedIds = new Set(selectedProducts.map((p) => p.id));

  return (
    <div className="space-y-5">
      {/* Top Action & Filter Strip (matching reference top bar) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Select Product
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-0.5 text-xs font-medium text-slate-600">
              {sourceProduct ? sourceProduct.category_name : "All Categories"}
            </span>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-0.5 text-xs text-slate-500">
              {products.length} products available · {selectedProducts.length}{" "}
              selected for comparison
            </span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search SKU or name..."
              className="w-44 sm:w-52 rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={classificationId}
            onChange={(e) => setClassificationId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Groupings</option>
            {classifications.map((cl) => (
              <option key={cl.id} value={cl.id}>
                {cl.name}
              </option>
            ))}
          </select>

          <select
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={selectedProducts.length < 2}
            onClick={onRunComparison}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <Scale className="h-3.5 w-3.5" />
            Compare ({selectedProducts.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <div className="h-8 w-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin mx-auto mb-3" />
          <p className="text-xs font-medium text-slate-500">
            Loading Source Datasheet & Suggested Results...
          </p>
        </div>
      ) : !sourceProduct ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-14 text-center">
          <FileText className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">
            No products found
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Adjust your filters or add a new product from the sidebar.
          </p>
        </div>
      ) : (
        /* Main Unified Table/Grid matching Reference: Source Datasheet (left) + Suggested Results (right) */
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          {/* Sub-header Bar */}
          <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50/70">
            <div className="col-span-12 lg:col-span-3 px-5 py-3.5 flex items-center justify-between border-b lg:border-b-0 lg:border-r border-slate-200">
              <span className="text-sm font-semibold text-slate-800">
                Source Datasheet
              </span>
              <select
                aria-label="Choose source product"
                value={sourceProduct.id}
                onChange={(e) => setSourceProductId(Number(e.target.value))}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-medium text-slate-700 focus:border-indigo-500 focus:outline-none max-w-[130px]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-12 lg:col-span-9 px-5 py-3.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Suggested Results ({suggestedProducts.length})
              </span>

              {/* Pagination Dots & Arrows (matching top-right dots in reference) */}
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: totalPages }).map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Page ${idx + 1}`}
                      onClick={() => setCardPage(idx)}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        idx === cardPage
                          ? "w-2.5 bg-indigo-600"
                          : "w-2.5 bg-slate-200 hover:bg-slate-300"
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={cardPage === 0}
                    onClick={() => setCardPage((p) => Math.max(0, p - 1))}
                    className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={cardPage >= totalPages - 1}
                    onClick={() =>
                      setCardPage((p) => Math.min(totalPages - 1, p + 1))
                    }
                    className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Scrollable Synchronized Comparison Matrix */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse table-fixed min-w-[980px]">
              <colgroup>
                <col className="w-[290px]" />
                {visibleSuggested.map((p) => (
                  <col key={p.id} className="w-[230px]" />
                ))}
              </colgroup>

              {/* Row 1: Datasheet Cards */}
              <thead>
                <tr className="border-b border-slate-200 align-top">
                  {/* Left: Source Datasheet Preview Card */}
                  <th className="p-4 text-left font-normal bg-slate-50/40 border-r border-slate-200 align-top">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                        <div>
                          <span className="font-mono text-xs font-bold text-indigo-700">
                            {sourceProduct.sku}
                          </span>
                          <p className="text-xs font-semibold text-slate-900 mt-0.5 line-clamp-1">
                            {sourceProduct.name}
                          </p>
                        </div>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          BASELINE
                        </span>
                      </div>

                      {/* Mini Datasheet Spec Box */}
                      <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1.5 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Brand</span>
                          <span className="font-medium text-slate-700">
                            {sourceProduct.brand_name || "—"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Manufacturer</span>
                          <span className="font-medium text-slate-700 truncate max-w-[130px]">
                            {sourceProduct.manufacturer_name || "—"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Origin</span>
                          <span className="font-medium text-slate-700">
                            {sourceProduct.country_of_origin || "—"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Price</span>
                          <span className="font-semibold text-slate-900">
                            {sourceProduct.unit_price
                              ? `${sourceProduct.currency} ${sourceProduct.unit_price}`
                              : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1 pt-1">
                        {sourceProduct.certificates.map((c, i) => (
                          <span
                            key={c.id ?? i}
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                          >
                            <ShieldCheck className="h-2.5 w-2.5" />
                            {c.certificate_name}
                          </span>
                        ))}
                      </div>
                    </div>
                  </th>

                  {/* Right: Suggested Result Cards */}
                  {visibleSuggested.map((product) => {
                    const isSelected = selectedIds.has(product.id);
                    const match = getMatchScore(product);

                    return (
                      <th
                        key={product.id}
                        className={`p-3.5 text-left font-normal border-r border-slate-100 last:border-r-0 align-top transition-colors ${
                          isSelected ? "bg-amber-50/90" : "bg-white"
                        }`}
                      >
                        <div className="space-y-3">
                          {/* Top Status Pill Bar (Green / Orange / Red) */}
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-block h-2.5 w-14 rounded-full ${match.barColor}`}
                              title={match.label}
                            />
                            <span className="text-[10px] font-semibold text-slate-400">
                              {match.label}
                            </span>
                          </div>

                          {/* Mini Datasheet Document Card */}
                          <div
                            onClick={() => onToggleProduct(product)}
                            className={`rounded-xl border p-3.5 space-y-2.5 cursor-pointer transition ${
                              isSelected
                                ? "border-amber-300 bg-white shadow-sm"
                                : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div className="min-w-0">
                                <div className="font-mono text-[11px] font-bold text-slate-900">
                                  {product.sku}
                                </div>
                                <div className="text-xs font-semibold text-slate-800 truncate">
                                  {product.name}
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1 text-[11px] text-slate-600 pt-1.5 border-t border-slate-100">
                              <div className="flex justify-between gap-1">
                                <span className="text-slate-400">Brand</span>
                                <span className="font-medium text-slate-800 truncate">
                                  {product.brand_name || "—"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-1">
                                <span className="text-slate-400">Origin</span>
                                <span className="font-medium text-slate-800">
                                  {product.country_of_origin || "—"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-1">
                                <span className="text-slate-400">Price</span>
                                <span className="font-bold text-slate-900">
                                  {product.unit_price
                                    ? `${product.currency} ${product.unit_price}`
                                    : "—"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-1">
                                <span className="text-slate-400">POC</span>
                                <span className="font-medium text-slate-700 truncate">
                                  {product.contact_name || "—"}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Orange Selected / Select Action Row */}
                          <div className="flex items-center gap-2">
                            {isSelected ? (
                              <button
                                type="button"
                                onClick={() => onToggleProduct(product)}
                                className="w-full rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-amber-600 transition cursor-pointer"
                              >
                                Selected
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setSourceProductId(product.id)}
                                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                                >
                                  Set Source
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleProduct(product)}
                                  className="flex-1 rounded-lg bg-amber-500 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-600 transition cursor-pointer"
                                >
                                  Select
                                </button>
                              </>
                            )}
                          </div>

                          {/* Bottom Pill Tags (matching slate + purple pills in reference) */}
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-slate-600 px-2.5 py-0.5 text-[10px] font-medium text-white truncate max-w-[95px]">
                              {product.classification_name || "Product"}
                            </span>
                            <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-medium text-white truncate flex-1 text-center">
                              {product.delivery_days !== null
                                ? `${product.delivery_days}d delivery`
                                : "Standard"}
                            </span>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              {/* Row 2+: Product Requirements Header & Aligned Check/Cross Matrix */}
              <tbody>
                <tr className="bg-slate-50/70 border-b border-slate-200">
                  <td className="px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Product Requirements
                  </td>
                  {visibleSuggested.map((p) => (
                    <td
                      key={p.id}
                      className={`px-3 py-2.5 text-center text-[11px] font-medium text-slate-400 border-r border-slate-100 last:border-r-0 ${
                        selectedIds.has(p.id) ? "bg-amber-50/50" : ""
                      }`}
                    >
                      Match vs {sourceProduct.sku}
                    </td>
                  ))}
                </tr>

                {requirementRows.map((row) => (
                  <tr
                    key={row.key}
                    className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/50"
                  >
                    {/* Left Requirement Label + Amber Dot + Expected Value */}
                    <td className="px-4 py-3 border-r border-slate-200">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-slate-700 truncate">
                            {row.label}
                          </span>
                          <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                        </div>
                        <span
                          title={row.sourceValue}
                          className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 truncate max-w-[115px]"
                        >
                          {row.sourceValue}
                        </span>
                      </div>
                    </td>

                    {/* Right Aligned Check / Cross Cells */}
                    {visibleSuggested.map((product) => {
                      const matched = row.isMatch(product, row.sourceValue);
                      const actualValue = row.getProductValue(product);
                      const isSelected = selectedIds.has(product.id);

                      return (
                        <td
                          key={product.id}
                          title={`${row.label}: ${actualValue}`}
                          className={`px-3 py-3 text-center border-r border-slate-100 last:border-r-0 ${
                            isSelected ? "bg-amber-50/35" : ""
                          }`}
                        >
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            {matched ? (
                              <Check className="h-4 w-4 text-emerald-500 stroke-[2.75]" />
                            ) : (
                              <X className="h-4 w-4 text-rose-500 stroke-[2.75]" />
                            )}
                            <span className="text-[10px] text-slate-500 truncate max-w-[190px]">
                              {actualValue}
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
      )}
    </div>
  );
}

