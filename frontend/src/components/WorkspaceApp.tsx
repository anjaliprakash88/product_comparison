"use client";

import { useCallback, useEffect, useState } from "react";
import { LogOut, X } from "lucide-react";
import {
  ApiError,
  compareProducts,
  fetchBrands,
  fetchCategories,
  fetchClassifications,
  fetchContacts,
  fetchSession,
  fetchSuppliers,
  logout,
} from "@/lib/api";
import type {
  Brand,
  ComparisonMatrix,
  PointOfContact,
  Product,
  ProductCategory,
  ProductClassification,
  SaveComparisonResponse,
  Supplier,
} from "@/types/api";
import { ComparisonPanel } from "./ComparisonPanel";
import { CreateProductPanel } from "./CreateProductPanel";
import { LoginView } from "./LoginView";
import { SavedComparisonsPanel } from "./SavedComparisonsPanel";
import { SelectProductWorkbench } from "./SelectProductWorkbench";

type TabId = "select" | "create" | "compare" | "saved";

const NAV_ITEMS: { id: TabId; label: string; shortLabel: string }[] = [
  { id: "select", label: "Products", shortLabel: "Products" },
  { id: "create", label: "Add Product", shortLabel: "Add" },
  { id: "compare", label: "Comparison", shortLabel: "Compare" },
  { id: "saved", label: "Saved Reports", shortLabel: "Saved" },
];

export function WorkspaceApp() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("select");

  // Master data
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [classifications, setClassifications] = useState<
    ProductClassification[]
  >([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [manufacturers, setManufacturers] = useState<Supplier[]>([]);
  const [distributors, setDistributors] = useState<Supplier[]>([]);
  const [contacts, setContacts] = useState<PointOfContact[]>([]);
  const [masterRefreshKey, setMasterRefreshKey] = useState(0);
  const [productsRefreshKey, setProductsRefreshKey] = useState(0);
  const [savedRefreshKey, setSavedRefreshKey] = useState(0);

  // Comparison state
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([]);
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);
  const [matrixProductIds, setMatrixProductIds] = useState<number[]>([]);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const session = await fetchSession();
        if (!cancelled && session.authenticated && session.username) {
          setUsername(session.username);
        }
      } catch {
        // not signed in
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthExpired = useCallback(() => {
    setUsername(null);
  }, []);

  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    async function loadMasterData() {
      try {
        const [cats, clss, brs, mfgs, dists, pocs] = await Promise.all([
          fetchCategories(100),
          fetchClassifications(100),
          fetchBrands(100),
          fetchSuppliers("oem"),
          fetchSuppliers("distributor"),
          fetchContacts(),
        ]);
        if (!cancelled) {
          setCategories(cats.results);
          setClassifications(clss.results);
          setBrands(brs.results);
          setManufacturers(mfgs.results);
          setDistributors(dists.results);
          setContacts(pocs.results);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleAuthExpired();
        }
      }
    }
    loadMasterData();
    return () => {
      cancelled = true;
    };
  }, [username, masterRefreshKey, handleAuthExpired]);

  async function handleLogout() {
    await logout();
    setUsername(null);
    setSelectedProducts([]);
    setMatrix(null);
    setActiveSavedId(null);
  }

  function handleToggleProduct(product: Product) {
    setSelectedProducts((prev) =>
      prev.some((item) => item.id === product.id)
        ? prev.filter((item) => item.id !== product.id)
        : [...prev, product]
    );
  }

  async function runComparisonForIds(
    ids: number[],
    savedId: number | null = null
  ) {
    if (ids.length < 2) return;
    setActiveTab("compare");
    setMatrixLoading(true);
    setMatrixError(null);
    setActiveSavedId(savedId);
    setMatrixProductIds(ids);

    try {
      setMatrix(await compareProducts(ids));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleAuthExpired();
        return;
      }
      setMatrix(null);
      setMatrixError(
        err instanceof Error ? err.message : "Failed to compare products."
      );
    } finally {
      setMatrixLoading(false);
    }
  }

  async function handleRunComparison() {
    if (selectedProducts.length < 2) return;
    await runComparisonForIds(
      selectedProducts.map((p) => p.id),
      null
    );
  }

  function handleSavedComparison(res: SaveComparisonResponse) {
    setActiveSavedId(res.comparison_id);
    setSavedRefreshKey((k) => k + 1);
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
      </div>
    );
  }

  if (!username) {
    return <LoginView onSuccess={(user) => setUsername(user)} />;
  }

  return (
    <div className="min-h-screen pb-32 sm:pb-28">
      {/* Responsive Masthead: 2 clean rows on mobile, 1 row on md+ */}
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setActiveTab("select")}
              className="flex cursor-pointer items-center gap-3"
            >
              <span className="font-serif text-lg sm:text-xl tracking-tight text-ink">
                ComparePro
              </span>
              <span className="gold-rule hidden sm:block" />
            </button>

            {/* Desktop Nav */}
            <nav className="hidden md:flex items-center gap-6">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const count =
                  item.id === "compare" && selectedProducts.length > 0
                    ? selectedProducts.length
                    : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`relative cursor-pointer whitespace-nowrap px-2 py-5 text-[11px] font-semibold uppercase tracking-[0.16em] transition ${
                      active ? "text-ink" : "text-muted hover:text-ink-soft"
                    }`}
                  >
                    {item.label}
                    {count !== null && (
                      <span className="ml-1.5 text-gold">({count})</span>
                    )}
                    {active && (
                      <span className="absolute inset-x-2 bottom-0 h-0.5 bg-gold" />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-3 sm:gap-4">
              <span className="text-xs sm:text-sm text-ink-soft truncate max-w-[120px] sm:max-w-none">
                {username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="cursor-pointer p-1.5 text-muted transition hover:text-burgundy"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mobile Sub-Navigation Tabs (< md) */}
          <nav className="grid grid-cols-4 border-t border-line/70 md:hidden -mx-4 px-2">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              const count =
                item.id === "compare" && selectedProducts.length > 0
                  ? selectedProducts.length
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative cursor-pointer py-2.5 text-center text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                    active ? "text-ink" : "text-muted"
                  }`}
                >
                  <span>{item.shortLabel}</span>
                  {count !== null && (
                    <span className="ml-1 text-gold">({count})</span>
                  )}
                  {active && (
                    <span className="absolute inset-x-3 bottom-0 h-0.5 bg-gold" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        {activeTab === "select" && (
          <SelectProductWorkbench
            categories={categories}
            classifications={classifications}
            brands={brands}
            selectedProducts={selectedProducts}
            onToggleProduct={handleToggleProduct}
            onRunComparison={handleRunComparison}
            onAuthExpired={handleAuthExpired}
            refreshKey={productsRefreshKey}
          />
        )}

        {activeTab === "create" && (
          <CreateProductPanel
            categories={categories}
            classifications={classifications}
            brands={brands}
            manufacturers={manufacturers}
            distributors={distributors}
            contacts={contacts}
            onMasterDataCreated={() => setMasterRefreshKey((k) => k + 1)}
            onProductCreated={() => setProductsRefreshKey((k) => k + 1)}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "compare" && (
          <ComparisonPanel
            matrix={matrix}
            productIds={matrixProductIds}
            loading={matrixLoading}
            error={matrixError}
            activeSavedId={activeSavedId}
            onSaved={handleSavedComparison}
            onGoToProducts={() => setActiveTab("select")}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "saved" && (
          <SavedComparisonsPanel
            refreshKey={savedRefreshKey}
            onOpenComparison={(ids, savedId) =>
              runComparisonForIds(ids, savedId)
            }
            onAuthExpired={handleAuthExpired}
          />
        )}
      </main>

      {/* Responsive Selection Tray */}
      {selectedProducts.length > 0 && activeTab !== "compare" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 sm:bottom-6 z-40 px-3 sm:px-6">
          <div className="pointer-events-auto mx-auto flex max-w-4xl flex-col justify-between gap-2.5 sm:gap-3 rounded-md border border-line-strong bg-paper px-4 py-3 sm:px-5 sm:py-3.5 shadow-[0_12px_40px_-12px_rgba(27,31,39,0.25)] sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
              <span className="eyebrow shrink-0 !text-gold">
                Selected {selectedProducts.length}
              </span>
              <span className="h-4 w-px shrink-0 bg-line" />
              {selectedProducts.map((product) => (
                <span
                  key={product.id}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-ivory px-2 py-1 text-xs text-ink-soft"
                >
                  <span className="font-mono text-[11px] text-ink">
                    {product.sku}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${product.sku}`}
                    onClick={() => handleToggleProduct(product)}
                    className="cursor-pointer p-0.5 text-muted hover:text-burgundy"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex shrink-0 items-center justify-between sm:justify-end gap-3 border-t border-line pt-2 sm:border-0 sm:pt-0">
              <button
                type="button"
                onClick={() => setSelectedProducts([])}
                className="cursor-pointer px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted hover:text-ink"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={selectedProducts.length < 2}
                onClick={handleRunComparison}
                className="btn-primary flex-1 sm:flex-initial"
              >
                {selectedProducts.length < 2
                  ? "Select one more"
                  : `Compare ${selectedProducts.length}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
