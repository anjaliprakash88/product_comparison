"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookmarkCheck,
  LayoutGrid,
  LogOut,
  PlusCircle,
  Scale,
  User,
  X,
} from "lucide-react";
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

  // Selected products for comparison
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([]);

  // Active comparison matrix state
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
    setSelectedProducts((prev) => {
      const exists = prev.some((item) => item.id === product.id);
      if (exists) {
        return prev.filter((item) => item.id !== product.id);
      }
      return [...prev, product];
    });
  }

  async function handleRunComparison() {
    if (selectedProducts.length < 2) return;
    const ids = selectedProducts.map((p) => p.id);
    setActiveTab("compare");
    setMatrixLoading(true);
    setMatrixError(null);
    setActiveSavedId(null);
    setMatrixProductIds(ids);

    try {
      const res = await compareProducts(ids);
      setMatrix(res);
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

  function handleSavedComparison(res: SaveComparisonResponse) {
    setActiveSavedId(res.comparison_id);
    setSavedRefreshKey((k) => k + 1);
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="h-8 w-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!username) {
    return <LoginView onSuccess={(user) => setUsername(user)} />;
  }

  const navItems: {
    id: TabId;
    label: string;
    icon: React.ReactNode;
    dot?: boolean;
  }[] = [
    {
      id: "select",
      label: "Select Product",
      icon: <LayoutGrid className="h-4 w-4" />,
    },
    {
      id: "create",
      label: "Add Product",
      icon: <PlusCircle className="h-4 w-4" />,
    },
    {
      id: "compare",
      label: "Compare Matrix",
      icon: <Scale className="h-4 w-4" />,
      dot: selectedProducts.length >= 2,
    },
    {
      id: "saved",
      label: "Saved & Exports",
      icon: <BookmarkCheck className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left Slim Dark Navy Icon Rail (matching reference sidebar) */}
      <aside className="sticky top-0 h-screen w-16 shrink-0 bg-[#111827] text-slate-400 flex flex-col items-center justify-between py-5 z-40">
        <div className="flex flex-col items-center gap-6">
          {/* Glowing Amber Brand Ring */}
          <button
            type="button"
            onClick={() => setActiveTab("select")}
            title="ComparePro"
            className="h-9 w-9 rounded-full border-2 border-amber-400 flex items-center justify-center text-amber-400 hover:bg-amber-400/10 transition cursor-pointer"
          >
            <Scale className="h-4 w-4" />
          </button>

          {/* Navigation Icons */}
          <nav className="flex flex-col items-center gap-3">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-10 w-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    active
                      ? "bg-slate-800 text-amber-400 shadow-inner"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  {item.icon}
                  {item.dot && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#111827]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile & Logout */}
        <div className="flex flex-col items-center gap-3">
          <div
            title={`Signed in as ${username}`}
            className="relative h-9 w-9 rounded-full bg-slate-800 text-slate-200 flex items-center justify-center text-xs font-semibold"
          >
            <User className="h-4 w-4" />
            <span className="absolute top-0 right-0 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-[#111827]" />
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 flex flex-col pb-24">
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-8 py-6">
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
              onAuthExpired={handleAuthExpired}
            />
          )}
        </main>
      </div>

      {/* Floating Comparison Bar */}
      {selectedProducts.length > 0 && activeTab !== "compare" && (
        <div className="fixed bottom-4 left-20 right-4 z-40 pointer-events-none">
          <div className="max-w-4xl mx-auto pointer-events-auto rounded-2xl border border-slate-700/40 bg-[#111827] text-white shadow-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="text-xs font-semibold text-amber-400 shrink-0">
                Selected ({selectedProducts.length}):
              </span>
              {selectedProducts.map((product) => (
                <span
                  key={product.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-100 shrink-0"
                >
                  <span className="font-mono text-amber-300">
                    {product.sku}
                  </span>
                  <span className="truncate max-w-[140px]">{product.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${product.sku}`}
                    onClick={() => handleToggleProduct(product)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedProducts([])}
                className="rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={selectedProducts.length < 2}
                onClick={handleRunComparison}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Scale className="h-3.5 w-3.5" />
                {selectedProducts.length < 2
                  ? "Select 1 more"
                  : `Compare ${selectedProducts.length} Products`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
