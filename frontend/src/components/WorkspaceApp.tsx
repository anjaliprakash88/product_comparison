"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookmarkCheck,
  Layers,
  LogOut,
  Package,
  Scale,
  User,
  X,
} from "lucide-react";
import {
  ApiError,
  compareOffers,
  fetchCategories,
  fetchSession,
  logout,
} from "@/lib/api";
import type {
  ComparisonMatrix,
  ProductCategory,
  SavedComparisonRecord,
  SupplierOfferItem,
} from "@/types/api";
import { ComparisonPanel } from "./ComparisonPanel";
import { LoginView } from "./LoginView";
import { OffersPanel } from "./OffersPanel";
import { ProductsPanel } from "./ProductsPanel";
import { SavedComparisonsPanel } from "./SavedComparisonsPanel";

type TabId = "offers" | "products" | "compare" | "saved";

const SAVED_STORAGE_KEY = "comparepro_saved_comparisons_v1";

export function WorkspaceApp() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("offers");

  // Shared reference data
  const [categories, setCategories] = useState<ProductCategory[]>([]);

  // Deep-link from Products -> Offers
  const [offerFocusCategory, setOfferFocusCategory] = useState<number | null>(
    null
  );
  const [offerFocusProduct, setOfferFocusProduct] = useState<number | null>(
    null
  );

  // Selected offers for comparison
  const [selectedOffers, setSelectedOffers] = useState<SupplierOfferItem[]>([]);

  // Active comparison matrix state
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);
  const [matrixOfferIds, setMatrixOfferIds] = useState<number[]>([]);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<number | null>(null);

  // Local history of saved comparisons
  const [savedRecords, setSavedRecords] = useState<SavedComparisonRecord[]>(
    () => {
      if (typeof window === "undefined") return [];
      try {
        const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SavedComparisonRecord[];
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore storage errors
      }
      return [];
    }
  );

  const persistSavedRecords = useCallback((next: SavedComparisonRecord[]) => {
    setSavedRecords(next);
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  // Check session on mount
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const session = await fetchSession();
        if (!cancelled && session.authenticated && session.username) {
          setUsername(session.username);
        }
      } catch {
        // not logged in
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

  // Load categories when signed in
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    async function loadCategories() {
      try {
        const res = await fetchCategories(1, 100);
        if (!cancelled) setCategories(res.results);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleAuthExpired();
        }
      }
    }
    loadCategories();
    return () => {
      cancelled = true;
    };
  }, [username, handleAuthExpired]);

  async function handleLogout() {
    await logout();
    setUsername(null);
    setSelectedOffers([]);
    setMatrix(null);
    setActiveSavedId(null);
  }

  function handleToggleOffer(offer: SupplierOfferItem) {
    setSelectedOffers((prev) => {
      const exists = prev.some((item) => item.id === offer.id);
      if (exists) {
        return prev.filter((item) => item.id !== offer.id);
      }
      return [...prev, offer];
    });
  }

  async function handleRunComparison() {
    if (selectedOffers.length < 2) return;
    const ids = selectedOffers.map((o) => o.id);
    setActiveTab("compare");
    setMatrixLoading(true);
    setMatrixError(null);
    setActiveSavedId(null);
    setMatrixOfferIds(ids);

    try {
      const res = await compareOffers(ids);
      setMatrix(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleAuthExpired();
        return;
      }
      setMatrix(null);
      setMatrixError(
        err instanceof Error ? err.message : "Failed to compare offers."
      );
    } finally {
      setMatrixLoading(false);
    }
  }

  function handleExploreOffers(categoryId: number, productId: number) {
    setOfferFocusCategory(categoryId);
    setOfferFocusProduct(productId);
    setActiveTab("offers");
  }

  function handleSavedComparison(record: SavedComparisonRecord) {
    setActiveSavedId(record.comparison_id);
    const updated = [
      record,
      ...savedRecords.filter((r) => r.comparison_id !== record.comparison_id),
    ];
    persistSavedRecords(updated);
  }

  function handleOpenSavedRecord(record: SavedComparisonRecord) {
    setMatrix(record.matrix);
    setMatrixOfferIds(record.matrix.offers.map((o) => o.offer_id));
    setActiveSavedId(record.comparison_id);
    setMatrixError(null);
    setActiveTab("compare");
  }

  function handleRemoveSavedRecord(comparisonId: number) {
    persistSavedRecords(
      savedRecords.filter((r) => r.comparison_id !== comparisonId)
    );
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="h-8 w-8 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!username) {
    return <LoginView onSuccess={(user) => setUsername(user)} />;
  }

  const tabs: { id: TabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: "offers",
      label: "Supplier Offers",
      icon: <Layers className="h-4 w-4" />,
    },
    {
      id: "products",
      label: "Product Catalog",
      icon: <Package className="h-4 w-4" />,
    },
    {
      id: "compare",
      label: "Compare Matrix",
      icon: <Scale className="h-4 w-4" />,
      badge: selectedOffers.length > 0 ? selectedOffers.length : undefined,
    },
    {
      id: "saved",
      label: "Saved & Exports",
      icon: <BookmarkCheck className="h-4 w-4" />,
      badge: savedRecords.length > 0 ? savedRecords.length : undefined,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-24">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Scale className="h-4 w-4" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-semibold text-slate-900 leading-tight">
                ComparePro
              </h1>
              <p className="text-[11px] text-slate-500">
                Procurement Comparison Workbench
              </p>
            </div>
          </div>

          {/* Nav Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* User Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
              <User className="h-3.5 w-3.5 text-slate-400" />
              {username}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === "offers" && (
          <OffersPanel
            key={`${offerFocusCategory ?? "all"}-${offerFocusProduct ?? "all"}`}
            categories={categories}
            initialCategoryId={offerFocusCategory}
            initialProductId={offerFocusProduct}
            selectedOffers={selectedOffers}
            onToggleOffer={handleToggleOffer}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "products" && (
          <ProductsPanel
            categories={categories}
            onExploreOffers={handleExploreOffers}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "compare" && (
          <ComparisonPanel
            matrix={matrix}
            offerIds={matrixOfferIds}
            loading={matrixLoading}
            error={matrixError}
            activeSavedId={activeSavedId}
            onSaved={handleSavedComparison}
            onGoToOffers={() => setActiveTab("offers")}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "saved" && (
          <SavedComparisonsPanel
            records={savedRecords}
            onOpenRecord={handleOpenSavedRecord}
            onRemoveRecord={handleRemoveSavedRecord}
            onAuthExpired={handleAuthExpired}
          />
        )}
      </main>

      {/* Floating Comparison Tray */}
      {selectedOffers.length > 0 && (
        <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
          <div className="max-w-4xl mx-auto pointer-events-auto rounded-2xl border border-slate-800/10 bg-slate-900 text-white shadow-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="text-xs font-semibold text-indigo-300 shrink-0">
                Selected ({selectedOffers.length}):
              </span>
              {selectedOffers.map((offer) => (
                <span
                  key={offer.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-100 shrink-0"
                >
                  <span>
                    {offer.supplier_name} (#{offer.id})
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove offer ${offer.id}`}
                    onClick={() => handleToggleOffer(offer)}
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
                onClick={() => setSelectedOffers([])}
                className="rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={selectedOffers.length < 2}
                onClick={handleRunComparison}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Scale className="h-3.5 w-3.5" />
                {selectedOffers.length < 2
                  ? "Select 1 more"
                  : `Compare ${selectedOffers.length} Offers`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

