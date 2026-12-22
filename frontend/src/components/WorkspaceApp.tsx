"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Boxes,
  ClipboardList,
  Globe2,
  LogOut,
  Menu,
  PlusCircle,
  Scale,
  Settings,
  Tags,
  X,
  type LucideIcon,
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
import {
  ComparisonPanel,
  type ComparisonReferenceMode,
} from "./ComparisonPanel";
import { CreateProductPanel } from "./CreateProductPanel";
import { LoginView } from "./LoginView";
import { PortalAccessPanel } from "./PortalAccessPanel";
import { SavedComparisonsPanel } from "./SavedComparisonsPanel";
import { SelectProductWorkbench } from "./SelectProductWorkbench";
import { SettingsPanel } from "./SettingsPanel";
import { SupplierOffersPanel } from "./SupplierOffersPanel";
import { TendersPanel } from "./TendersPanel";

type TabId =
  | "select"
  | "create"
  | "offers"
  | "compare"
  | "portal"
  | "tenders"
  | "saved"
  | "settings";

const VALID_TABS: Set<TabId> = new Set([
  "select",
  "create",
  "offers",
  "compare",
  "portal",
  "tenders",
  "saved",
  "settings",
]);

interface NavItem {
  id: TabId;
  label: string;
  icon: LucideIcon;
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Catalogue",
    items: [
      { id: "select", label: "Products", icon: Boxes },
      { id: "create", label: "Add Product", icon: PlusCircle },
      { id: "offers", label: "Offers", icon: Tags },
    ],
  },
  {
    heading: "Sourcing",
    items: [
      { id: "tenders", label: "Tenders & BOQ", icon: ClipboardList },
      { id: "portal", label: "Buyer Portals", icon: Globe2 },
    ],
  },
  {
    heading: "Analysis",
    items: [
      { id: "compare", label: "Comparison", icon: Scale },
      { id: "saved", label: "Saved Reports", icon: Archive },
    ],
  },
  {
    heading: "Account",
    items: [{ id: "settings", label: "Settings", icon: Settings }],
  },
];

const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function WorkspaceApp() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Close the sidebar with the Escape key
  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileNavOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);
  const [username, setUsername] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get(
        "tab"
      ) as TabId | null;
      if (param && VALID_TABS.has(param)) {
        return param;
      }
    }
    return "select";
  });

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

  // Portal -> Tenders cross-link filter & Back-to-Tender target
  const [tendersPortalFilterId, setTendersPortalFilterId] = useState<
    number | null
  >(null);
  const [activeTenderReturnId, setActiveTenderReturnId] = useState<
    number | null
  >(null);

  // Active product being edited in CreateProductPanel
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Comparison state (supports Existing Product & Tender Requirement reference modes)
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([]);
  const [comparisonMode, setComparisonMode] =
    useState<ComparisonReferenceMode>(() => {
      if (typeof window !== "undefined") {
        const ref = new URLSearchParams(window.location.search).get("ref");
        if (ref === "requirement") return "requirement";
      }
      return "product";
    });
  const [comparisonTenderId, setComparisonTenderId] = useState<number | null>(
    () => {
      if (typeof window !== "undefined") {
        const val = Number(
          new URLSearchParams(window.location.search).get("tender")
        );
        if (Number.isInteger(val) && val > 0) return val;
      }
      return null;
    }
  );
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);
  const [matrixProductIds, setMatrixProductIds] = useState<number[]>([]);
  const [matrixRequirementId, setMatrixRequirementId] = useState<number | null>(
    () => {
      if (typeof window !== "undefined") {
        const val = Number(
          new URLSearchParams(window.location.search).get("requirement")
        );
        if (Number.isInteger(val) && val > 0) return val;
      }
      return null;
    }
  );
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<number | null>(null);
  const [returnToComparisonContext, setReturnToComparisonContext] = useState<{
    tenderId: number;
    requirementId: number;
  } | null>(null);

  // Persist tab & tender/BOQ comparison reference context in URL for page refresh safety
  useEffect(() => {
    if (typeof window === "undefined" || checkingAuth || !username) return;
    const params = new URLSearchParams();
    params.set("tab", activeTab);
    if (activeTab === "compare" && comparisonMode === "requirement") {
      params.set("ref", "requirement");
      if (comparisonTenderId) params.set("tender", String(comparisonTenderId));
      if (matrixRequirementId)
        params.set("requirement", String(matrixRequirementId));
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  }, [
    checkingAuth,
    username,
    activeTab,
    comparisonMode,
    comparisonTenderId,
    matrixRequirementId,
  ]);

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
    setMatrixRequirementId(null);
    setActiveSavedId(null);
  }

  function handleToggleProduct(product: Product) {
    setSelectedProducts((prev) =>
      prev.some((item) => item.id === product.id)
        ? prev.filter((item) => item.id !== product.id)
        : [...prev, product]
    );
  }

  const runComparison = useCallback(
    async (options: {
      ids?: number[];
      requirementId?: number | null;
      tenderId?: number | null;
      savedId?: number | null;
    }) => {
      const ids = options.ids ?? [];
      const reqId = options.requirementId ?? null;
      if (!reqId && ids.length < 2) return;

      setActiveTab("compare");
      setComparisonMode(reqId ? "requirement" : "product");
      if (options.tenderId !== undefined) {
        setComparisonTenderId(options.tenderId);
      }
      setMatrixLoading(true);
      setMatrixError(null);
      setActiveSavedId(options.savedId ?? null);
      setMatrixProductIds(ids);
      setMatrixRequirementId(reqId);

      try {
        const res = await compareProducts(
          ids.length >= 1 ? ids : undefined,
          reqId
        );
        setMatrix(res);
        if (res.requirement_baseline?.tender_id) {
          setComparisonTenderId(res.requirement_baseline.tender_id);
        }
        if (ids.length === 0 && res.products.length >= 1) {
          setMatrixProductIds(res.products.map((p) => p.product_id));
        }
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
    },
    [handleAuthExpired]
  );

  const handleOpenTenderComparison = useCallback(
    (tenderId: number, requirementId: number) => {
      setComparisonMode("requirement");
      setComparisonTenderId(tenderId);
      setMatrixRequirementId(requirementId);
      setMatrix(null);
      setMatrixError(null);
      setMatrixProductIds([]);
      setActiveSavedId(null);
      setActiveTab("compare");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    []
  );

  const handleSelectTenderRequirement = useCallback(
    (nextTenderId: number | null, nextReqId: number | null) => {
      setComparisonTenderId(nextTenderId);
      setMatrixRequirementId(nextReqId);
      setMatrix(null);
      setMatrixError(null);
      setMatrixProductIds([]);
      setActiveSavedId(null);
    },
    []
  );

  const handleRunRequirementComparison = useCallback(
    (reqId: number, ids: number[]) => {
      void runComparison({
        ids,
        requirementId: reqId,
        savedId: null,
      });
    },
    [runComparison]
  );

  async function handleRunComparison() {
    if (selectedProducts.length < 2) return;
    await runComparison({
      ids: selectedProducts.map((p) => p.id),
      requirementId: null,
      savedId: null,
    });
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

  const activeLabel =
    ALL_NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? "";

  function goToTab(id: TabId) {
    if (id === "create") {
      setEditingProduct(null);
    }
    setActiveTab(id);
    setMobileNavOpen(false);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <button
        type="button"
        onClick={() => goToTab("select")}
        className="flex cursor-pointer flex-col items-start px-7 pt-9 pb-7 text-left"
      >
        <span className="font-serif text-2xl tracking-tight text-ivory">
          ComparePro
        </span>
        <span className="mt-3 h-px w-10 bg-gold" />
        <span className="mt-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-ivory/45">
          Procurement Suite
        </span>
      </button>

      {/* Grouped navigation */}
      <nav className="flex-1 space-y-7 overflow-y-auto px-4 pb-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold/80">
              {group.heading}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                const count =
                  item.id === "compare" && selectedProducts.length > 0
                    ? selectedProducts.length
                    : null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => goToTab(item.id)}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex w-full cursor-pointer items-center gap-3 rounded-sm px-3 py-2.5 text-left text-[13px] transition ${
                        active
                          ? "bg-ivory/10 font-medium text-ivory"
                          : "text-ivory/60 hover:bg-ivory/5 hover:text-ivory"
                      }`}
                    >
                      {active && (
                        <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-gold" />
                      )}
                      <Icon
                        className={`h-4 w-4 shrink-0 transition ${
                          active
                            ? "text-gold"
                            : "text-ivory/45 group-hover:text-gold"
                        }`}
                      />
                      <span className="flex-1 truncate tracking-wide">
                        {item.label}
                      </span>
                      {count !== null && (
                        <span className="rounded-full bg-gold px-1.5 py-px text-[10px] font-semibold text-navy-deep">
                          {count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User footer */}
      <div className="border-t border-ivory/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold/50 font-serif text-sm uppercase text-gold">
            {username.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ivory">{username}</p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-ivory/40">
              Signed in
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="cursor-pointer rounded-sm p-2 text-ivory/50 transition hover:bg-ivory/10 hover:text-ivory"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen pb-32 sm:pb-28">
      {/* Top Bar (all screen sizes) — menu button reveals the sidebar */}
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
              className="-ml-2 cursor-pointer rounded-sm p-2 text-ink-soft transition hover:bg-parchment hover:text-ink"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => goToTab("select")}
              className="flex cursor-pointer items-center gap-3"
            >
              <span className="font-serif text-lg tracking-tight text-ink sm:text-xl">
                ComparePro
              </span>
              <span className="gold-rule hidden sm:block" />
            </button>
          </div>

          <p className="hidden text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-dark sm:block">
            {activeLabel}
          </p>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden max-w-[140px] truncate text-sm text-ink-soft sm:block">
              {username}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="-mr-2 cursor-pointer rounded-sm p-2 text-muted transition hover:text-burgundy"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-in Sidebar Drawer (hidden by default, all screen sizes) */}
      <div
        className={`fixed inset-0 z-50 ${
          mobileNavOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
        aria-hidden={!mobileNavOpen}
      >
        <button
          type="button"
          tabIndex={mobileNavOpen ? 0 : -1}
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className={`absolute inset-0 cursor-pointer bg-navy-deep/60 backdrop-blur-[2px] transition-opacity duration-300 ${
            mobileNavOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <aside
          className={`absolute inset-y-0 left-0 w-72 max-w-[85%] bg-navy-deep shadow-2xl transition-transform duration-300 ease-out ${
            mobileNavOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <span className="absolute inset-y-0 right-0 w-px bg-gold/25" />
          <button
            type="button"
            tabIndex={mobileNavOpen ? 0 : -1}
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
            className="absolute top-4 right-4 z-10 cursor-pointer rounded-sm p-1.5 text-ivory/60 transition hover:text-ivory"
          >
            <X className="h-4 w-4" />
          </button>
          {sidebarContent}
        </aside>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-12">
        {activeTab === "select" && (
          <SelectProductWorkbench
            categories={categories}
            classifications={classifications}
            brands={brands}
            selectedProducts={selectedProducts}
            onToggleProduct={handleToggleProduct}
            onEditProduct={(product) => {
              setEditingProduct(product);
              setActiveTab("create");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onRunComparison={handleRunComparison}
            onAuthExpired={handleAuthExpired}
            refreshKey={productsRefreshKey}
          />
        )}

        {activeTab === "create" && (
          <div className="space-y-4">
            {returnToComparisonContext && (
              <div className="card border-gold/40 bg-gold-soft/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink">
                  Adding a catalogue product for Tender BOQ comparison. Your
                  tender &amp; BOQ context is preserved.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const ctx = returnToComparisonContext;
                    setReturnToComparisonContext(null);
                    handleOpenTenderComparison(ctx.tenderId, ctx.requirementId);
                  }}
                  className="btn-primary !py-1.5 text-xs"
                >
                  Return to BOQ Comparison
                </button>
              </div>
            )}
            <CreateProductPanel
              key={editingProduct ? `edit-${editingProduct.id}` : "new-product"}
              editingProduct={editingProduct}
              categories={categories}
              classifications={classifications}
              brands={brands}
              manufacturers={manufacturers}
              distributors={distributors}
              contacts={contacts}
              onMasterDataCreated={() => setMasterRefreshKey((k) => k + 1)}
              onProductCreated={(savedProduct) => {
                setProductsRefreshKey((k) => k + 1);
                setSelectedProducts((prev) =>
                  prev.map((p) => (p.id === savedProduct.id ? savedProduct : p))
                );
                if (editingProduct) {
                  setEditingProduct(null);
                  setActiveTab("select");
                }
              }}
              onCancelEdit={() => {
                setEditingProduct(null);
                setActiveTab("select");
              }}
              onAuthExpired={handleAuthExpired}
            />
          </div>
        )}

        {activeTab === "offers" && (
          <div className="space-y-4">
            {returnToComparisonContext && (
              <div className="card border-gold/40 bg-gold-soft/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink">
                  Managing supplier offers for Tender BOQ comparison. Your
                  tender &amp; BOQ context is preserved.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const ctx = returnToComparisonContext;
                    setReturnToComparisonContext(null);
                    handleOpenTenderComparison(ctx.tenderId, ctx.requirementId);
                  }}
                  className="btn-primary !py-1.5 text-xs"
                >
                  Return to BOQ Comparison
                </button>
              </div>
            )}
            <SupplierOffersPanel
              categories={categories}
              classifications={classifications}
              brands={brands}
              onAuthExpired={handleAuthExpired}
            />
          </div>
        )}

        {activeTab === "compare" && (
          <ComparisonPanel
            matrix={matrix}
            productIds={matrixProductIds}
            referenceMode={comparisonMode}
            onReferenceModeChange={(mode) => {
              setComparisonMode(mode);
              setMatrixError(null);
              if (mode === "product" && matrix?.requirement_baseline) {
                setMatrix(null);
                setMatrixRequirementId(null);
              }
            }}
            tenderId={comparisonTenderId}
            requirementId={matrixRequirementId}
            onSelectTenderRequirement={handleSelectTenderRequirement}
            onRunRequirementComparison={handleRunRequirementComparison}
            brands={brands}
            loading={matrixLoading}
            error={matrixError}
            activeSavedId={activeSavedId}
            productsRefreshKey={productsRefreshKey}
            onSaved={handleSavedComparison}
            onGoToProducts={() => setActiveTab("select")}
            onGoToAddProduct={() => {
              if (comparisonTenderId && matrixRequirementId) {
                setReturnToComparisonContext({
                  tenderId: comparisonTenderId,
                  requirementId: matrixRequirementId,
                });
              }
              setEditingProduct(null);
              setActiveTab("create");
            }}
            onGoToOffers={() => {
              if (comparisonTenderId && matrixRequirementId) {
                setReturnToComparisonContext({
                  tenderId: comparisonTenderId,
                  requirementId: matrixRequirementId,
                });
              }
              setActiveTab("offers");
            }}
            onBackToTender={(tid) => {
              setActiveTenderReturnId(tid);
              setActiveTab("tenders");
            }}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "portal" && (
          <PortalAccessPanel
            onOpenTendersForPortal={(portalId) => {
              setTendersPortalFilterId(portalId);
              setActiveTab("tenders");
            }}
            onOpenSettings={() => goToTab("settings")}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "settings" && (
          <SettingsPanel
            username={username}
            onGoToPortals={() => goToTab("portal")}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "tenders" && (
          <TendersPanel
            key={`${tendersPortalFilterId ?? "all"}-${activeTenderReturnId ?? "list"}`}
            categories={categories}
            classifications={classifications}
            initialPortalFilterId={tendersPortalFilterId}
            initialTenderId={activeTenderReturnId}
            onCompareRequirement={(tenderId, reqId) =>
              handleOpenTenderComparison(tenderId, reqId)
            }
            onGoToPortals={() => setActiveTab("portal")}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {activeTab === "saved" && (
          <SavedComparisonsPanel
            refreshKey={savedRefreshKey}
            onOpenComparison={(ids, savedId, reqId) =>
              runComparison({
                ids,
                requirementId: reqId ?? null,
                savedId,
              })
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
