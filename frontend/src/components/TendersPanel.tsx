"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  Layers,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ApiError,
  createTender,
  createTenderRequirement,
  deleteRequirementSelection,
  deleteTender,
  deleteTenderDocument,
  deleteTenderRequirement,
  fetchCategoryRequirementTemplate,
  fetchPortalAccessList,
  fetchTenderDetail,
  fetchTenderResponsePackage,
  fetchTenders,
  getTenderDocumentDownloadUrl,
  updateRequirementSelection,
  updateTender,
  uploadTenderDocuments,
} from "@/lib/api";
import {
  SUBMISSION_DOC_TYPES,
  TENDER_DOC_TYPES,
  TENDER_STATUSES,
  TENDER_TYPES,
  type BuyerPortalAccessRecord,
  type CategoryRequirementTemplate,
  type ProductCategory,
  type ProductClassification,
  type TenderDocType,
  type TenderProductSelectionItem,
  type TenderRecord,
  type TenderRequirementRecord,
  type TenderResponsePackage,
  type TenderStatus,
  type TenderType,
} from "@/types/api";

interface TendersPanelProps {
  categories: ProductCategory[];
  classifications: ProductClassification[];
  initialPortalFilterId?: number | null;
  initialTenderId?: number | null;
  onCompareRequirement: (tenderId: number, requirementId: number) => void;
  onGoToPortals: () => void;
  onAuthExpired: () => void;
}

function tenderStatusBadgeTone(status: TenderStatus): string {
  switch (status) {
    case "selected":
    case "submitted":
      return "border-forest/30 bg-forest-soft text-forest";
    case "sourcing":
    case "comparing":
      return "border-gold/40 bg-gold-soft text-gold-dark";
    case "under_review":
      return "border-navy/30 bg-parchment text-navy";
    default:
      return "border-line bg-parchment text-ink-soft";
  }
}

export function TendersPanel({
  categories,
  classifications,
  initialPortalFilterId = null,
  initialTenderId = null,
  onCompareRequirement,
  onGoToPortals,
  onAuthExpired,
}: TendersPanelProps) {
  // Buyer Portals (Issuing Organisations & Countries)
  const [portals, setPortals] = useState<BuyerPortalAccessRecord[]>([]);

  // Tenders list & filters
  const [tenders, setTenders] = useState<TenderRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterPortalId, setFilterPortalId] = useState<string>(
    initialPortalFilterId ? String(initialPortalFilterId) : ""
  );

  // Active tender unified workspace (same 3 tabs for all tender types)
  const [activeTender, setActiveTender] = useState<TenderRecord | null>(null);
  const [activeSection, setActiveSection] = useState<
    "documents" | "boq_sourcing" | "response_package"
  >("boq_sourcing");
  const [responsePackage, setResponsePackage] =
    useState<TenderResponsePackage | null>(null);
  const [packageLoading, setPackageLoading] = useState(false);

  // Feedback banners
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Create Tender Form (Basic Information)
  const [showCreateTender, setShowCreateTender] = useState(false);
  const [newPortalId, setNewPortalId] = useState("");
  const [newTenderNumber, setNewTenderNumber] = useState("");
  const [newTenderType, setNewTenderType] = useState<TenderType>("RFQ");
  const [newStatus, setNewStatus] = useState<TenderStatus>("draft");
  const [newTitle, setNewTitle] = useState("");
  const [newIssuedDate, setNewIssuedDate] = useState("");
  const [newDeadlineDate, setNewDeadlineDate] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creatingTender, setCreatingTender] = useState(false);

  // Upload Submission Document Form (inside Document Submission tab)
  const [subDocType, setSubDocType] = useState<TenderDocType>("final_quotation");
  const [subDocTitle, setSubDocTitle] = useState("");
  const [subDocFiles, setSubDocFiles] = useState<File[]>([]);
  const [uploadingSubDocs, setUploadingSubDocs] = useState(false);

  // Upload Tender Documents Form
  const [docType, setDocType] = useState<TenderDocType>("boq");
  const [docTitle, setDocTitle] = useState("");
  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [uploadingDocs, setUploadingDocs] = useState(false);

  // Add BOQ Requirement Form
  const [showAddBoq, setShowAddBoq] = useState(false);
  const [boqNumber, setBoqNumber] = useState("");
  const [reqProductName, setReqProductName] = useState("");
  const [reqCategoryId, setReqCategoryId] = useState<string>(
    categories[0] ? String(categories[0].id) : ""
  );
  const [reqClassificationId, setReqClassificationId] = useState("");
  const [reqQuantity, setReqQuantity] = useState("1");
  const [reqUom, setReqUom] = useState("Nos");
  const [reqTargetPrice, setReqTargetPrice] = useState("");
  const [reqDeliveryPeriod, setReqDeliveryPeriod] = useState("");
  const [reqWarranty, setReqWarranty] = useState("");
  const [reqDeliveryAddress, setReqDeliveryAddress] = useState("");
  const [reqStandardsNotes, setReqStandardsNotes] = useState("");
  const [categoryTemplate, setCategoryTemplate] =
    useState<CategoryRequirementTemplate | null>(null);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [specValues, setSpecValues] = useState<
    Record<number, { value: string; mandatory: boolean }>
  >({});
  const [selectedCertIds, setSelectedCertIds] = useState<
    Record<number, boolean>
  >({});
  const [customCertName, setCustomCertName] = useState("");
  const [customCerts, setCustomCerts] = useState<
    { name: string; mandatory: boolean }[]
  >([]);
  const [creatingBoq, setCreatingBoq] = useState(false);

  // Edit Existing Selection Inline State
  const [editingSelectionId, setEditingSelectionId] = useState<number | null>(
    null
  );
  const [editSelQty, setEditSelQty] = useState("");
  const [editSelNotes, setEditSelNotes] = useState("");

  // Auto-open specific tender when returning from Product Comparison ("Back to Tender")
  useEffect(() => {
    if (!initialTenderId) return;
    let cancelled = false;
    async function loadInitialTender() {
      try {
        const detail = await fetchTenderDetail(initialTenderId!);
        if (!cancelled) {
          setActiveTender(detail);
          setActiveSection("boq_sourcing");
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      }
    }
    loadInitialTender();
    return () => {
      cancelled = true;
    };
  }, [initialTenderId, onAuthExpired]);

  // Load buyer portals once
  useEffect(() => {
    let cancelled = false;
    async function loadInit() {
      try {
        const portalRes = await fetchPortalAccessList({
          page: 1,
          pageSize: 100,
        });
        if (!cancelled) {
          setPortals(portalRes.results);
          if (portalRes.results.length > 0) {
            setNewPortalId((prev) => prev || String(portalRes.results[0].id));
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      }
    }
    loadInit();
    return () => {
      cancelled = true;
    };
  }, [onAuthExpired]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load tenders list
  useEffect(() => {
    let cancelled = false;
    async function loadTenders() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTenders({
          status: filterStatus || undefined,
          tenderType: filterType || undefined,
          buyerPortalId: filterPortalId ? Number(filterPortalId) : null,
          search: searchTerm || undefined,
          page: 1,
          pageSize: 50,
        });
        if (!cancelled) {
          setTenders(res.results);
          setTotalCount(res.count);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load tenders."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadTenders();
    return () => {
      cancelled = true;
    };
  }, [
    filterStatus,
    filterType,
    filterPortalId,
    searchTerm,
    listRefreshKey,
    onAuthExpired,
  ]);

  // Load dynamic category template when Add BOQ form is open & category changes
  useEffect(() => {
    if (!showAddBoq || !reqCategoryId) return;
    let cancelled = false;
    async function loadTemplate() {
      setTemplateLoading(true);
      try {
        const tpl = await fetchCategoryRequirementTemplate(
          Number(reqCategoryId)
        );
        if (!cancelled) {
          setCategoryTemplate(tpl);
          const initSpecs: Record<
            number,
            { value: string; mandatory: boolean }
          > = {};
          for (const attr of tpl.attributes) {
            initSpecs[attr.id] = {
              value: "",
              mandatory: attr.is_required,
            };
          }
          setSpecValues(initSpecs);

          const initCerts: Record<number, boolean> = {};
          for (const cert of tpl.certificates) {
            initCerts[cert.id] = cert.is_mandatory;
          }
          setSelectedCertIds(initCerts);
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      } finally {
        if (!cancelled) setTemplateLoading(false);
      }
    }
    loadTemplate();
    return () => {
      cancelled = true;
    };
  }, [showAddBoq, reqCategoryId, onAuthExpired]);

  // Load compliance & response package when switching to "response_package" section
  useEffect(() => {
    if (!activeTender || activeSection !== "response_package") return;
    const tenderId = activeTender.id;
    let cancelled = false;
    async function loadPackage() {
      setPackageLoading(true);
      try {
        const pkg = await fetchTenderResponsePackage(tenderId);
        if (!cancelled) setResponsePackage(pkg);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Failed to build tender response package."
        );
      } finally {
        if (!cancelled) setPackageLoading(false);
      }
    }
    loadPackage();
    return () => {
      cancelled = true;
    };
  }, [activeTender, activeSection, onAuthExpired]);

  function resetCreateTenderForm() {
    setNewTenderType("RFQ");
    setNewStatus("draft");
    setNewTenderNumber("");
    setNewTitle("");
    setNewIssuedDate("");
    setNewDeadlineDate("");
    setNewDescription("");
  }

  function openTenderWorkspace(tender: TenderRecord) {
    setActiveTender(tender);
    setShowAddBoq(false);
    setDocType("specification");
    setActiveSection("boq_sourcing");
  }

  async function refreshActiveTender(tenderId: number) {
    try {
      const fresh = await fetchTenderDetail(tenderId);
      setActiveTender(fresh);
      setListRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
      }
    }
  }

  async function handleCreateTender(e: FormEvent) {
    e.preventDefault();
    if (!newPortalId || !newTenderNumber.trim() || !newTitle.trim()) return;
    setCreatingTender(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createTender({
        buyer_portal: Number(newPortalId),
        tender_number: newTenderNumber.trim(),
        tender_type: newTenderType,
        title: newTitle.trim(),
        status: newStatus,
        issued_date: newIssuedDate || null,
        deadline_date: newDeadlineDate || null,
        description: newDescription.trim(),
      });
      resetCreateTenderForm();
      setShowCreateTender(false);
      openTenderWorkspace(created);
      setListRefreshKey((k) => k + 1);
      setNotice(
        `Tender ${created.tender_number} (${created.tender_type}) created.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to create tender.");
    } finally {
      setCreatingTender(false);
    }
  }

  async function handleStatusChange(tender: TenderRecord, next: TenderStatus) {
    if (
      next === "submitted" &&
      !window.confirm(
        `Confirm that the response for ${tender.tender_number} has actually been submitted to ${tender.buyer_company}?`
      )
    ) {
      return;
    }
    setBusyKey(`status-${tender.id}`);
    setError(null);
    try {
      const updated = await updateTender(tender.id, { status: next });
      setActiveTender((prev) => (prev?.id === updated.id ? updated : prev));
      setListRefreshKey((k) => k + 1);
      setNotice(
        `Tender ${updated.tender_number} status updated to ${updated.status_display ?? updated.status}.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to update tender status."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUploadSubmissionDocs(e: FormEvent) {
    e.preventDefault();
    if (!activeTender || subDocFiles.length === 0) return;
    setUploadingSubDocs(true);
    setError(null);
    try {
      await uploadTenderDocuments({
        tenderId: activeTender.id,
        docType: subDocType,
        title: subDocTitle,
        files: subDocFiles,
      });
      setSubDocTitle("");
      setSubDocFiles([]);
      await refreshActiveTender(activeTender.id);
      setNotice("Submission document(s) attached.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Failed to upload submission documents."
      );
    } finally {
      setUploadingSubDocs(false);
    }
  }

  async function handleDeleteDocument(docId: number) {
    if (!activeTender) return;
    if (!window.confirm("Delete this uploaded tender document?")) return;
    setBusyKey(`del-doc-${docId}`);
    setError(null);
    try {
      await deleteTenderDocument(activeTender.id, docId);
      await refreshActiveTender(activeTender.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to delete document."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteTender(tender: TenderRecord) {
    if (
      !window.confirm(
        `Delete tender ${tender.tender_number} (${tender.title}) and all its BOQ items?`
      )
    ) {
      return;
    }
    setBusyKey(`del-tender-${tender.id}`);
    setError(null);
    try {
      await deleteTender(tender.id);
      if (activeTender?.id === tender.id) {
        setActiveTender(null);
      }
      setListRefreshKey((k) => k + 1);
      setNotice(`Tender ${tender.tender_number} deleted.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to delete tender.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUploadDocs(e: FormEvent) {
    e.preventDefault();
    if (!activeTender || docFiles.length === 0) return;
    setUploadingDocs(true);
    setError(null);
    try {
      await uploadTenderDocuments({
        tenderId: activeTender.id,
        docType,
        title: docTitle,
        files: docFiles,
      });
      setDocTitle("");
      setDocFiles([]);
      await refreshActiveTender(activeTender.id);
      setNotice("Supporting tender document(s) uploaded.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to upload documents."
      );
    } finally {
      setUploadingDocs(false);
    }
  }

  function handleAddCustomCert() {
    const cleaned = customCertName.trim();
    if (!cleaned) return;
    if (
      !customCerts.some((c) => c.name.toLowerCase() === cleaned.toLowerCase())
    ) {
      setCustomCerts((prev) => [...prev, { name: cleaned, mandatory: true }]);
    }
    setCustomCertName("");
  }

  async function handleCreateBoq(e: FormEvent) {
    e.preventDefault();
    if (
      !activeTender ||
      !boqNumber.trim() ||
      !reqProductName.trim() ||
      !reqCategoryId
    ) {
      return;
    }
    setCreatingBoq(true);
    setError(null);
    try {
      const specsPayload = Object.entries(specValues)
        .filter(([, item]) => item.value.trim() !== "")
        .map(([attrId, item]) => ({
          attribute: Number(attrId),
          value_text: item.value.trim(),
          is_mandatory: item.mandatory,
        }));

      const certsPayload: {
        approval_requirement?: number | null;
        certificate_name: string;
        is_mandatory: boolean;
      }[] = [];

      if (categoryTemplate) {
        for (const cert of categoryTemplate.certificates) {
          if (selectedCertIds[cert.id]) {
            certsPayload.push({
              approval_requirement: cert.id,
              certificate_name: cert.approval_code || cert.name,
              is_mandatory: true,
            });
          }
        }
      }
      for (const custom of customCerts) {
        certsPayload.push({
          approval_requirement: null,
          certificate_name: custom.name,
          is_mandatory: custom.mandatory,
        });
      }

      const createdReq = await createTenderRequirement(activeTender.id, {
        boq_number: boqNumber.trim(),
        required_product_name: reqProductName.trim(),
        category: Number(reqCategoryId),
        classification: reqClassificationId
          ? Number(reqClassificationId)
          : null,
        quantity: reqQuantity || "1",
        uom: reqUom.trim() || "Nos",
        buyer_target_price: reqTargetPrice.trim() || null,
        delivery_period: reqDeliveryPeriod.trim(),
        warranty: reqWarranty.trim(),
        delivery_address: reqDeliveryAddress.trim(),
        standards_notes: reqStandardsNotes.trim(),
        specifications: specsPayload,
        certificates: certsPayload,
      });

      setBoqNumber("");
      setReqProductName("");
      setReqQuantity("1");
      setReqTargetPrice("");
      setReqDeliveryPeriod("");
      setReqWarranty("");
      setReqDeliveryAddress("");
      setReqStandardsNotes("");
      setCustomCerts([]);
      setShowAddBoq(false);
      await refreshActiveTender(activeTender.id);
      setNotice(
        `BOQ ${createdReq.boq_number} added. Click "Compare Products" to evaluate catalogue products against this requirement.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to add BOQ requirement."
      );
    } finally {
      setCreatingBoq(false);
    }
  }

  async function handleDeleteBoq(req: TenderRequirementRecord) {
    if (!activeTender) return;
    if (!window.confirm(`Delete BOQ ${req.boq_number} (${req.required_product_name})?`)) {
      return;
    }
    setBusyKey(`del-req-${req.id}`);
    setError(null);
    try {
      await deleteTenderRequirement(req.id);
      await refreshActiveTender(activeTender.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to delete BOQ item."
      );
    } finally {
      setBusyKey(null);
    }
  }

  function startEditSelection(sel: TenderProductSelectionItem) {
    setEditingSelectionId(sel.id);
    setEditSelQty(sel.selected_quantity);
    setEditSelNotes(sel.compliance_notes);
  }

  async function handleUpdateSelection(e: FormEvent, selectionId: number) {
    e.preventDefault();
    if (!activeTender || !editSelQty.trim()) return;
    setBusyKey(`sel-upd-${selectionId}`);
    setError(null);
    try {
      await updateRequirementSelection(selectionId, {
        selected_quantity: editSelQty.trim(),
        compliance_notes: editSelNotes,
      });
      setEditingSelectionId(null);
      await refreshActiveTender(activeTender.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to update selection."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteSelection(selectionId: number) {
    if (!activeTender) return;
    setBusyKey(`sel-del-${selectionId}`);
    setError(null);
    try {
      await deleteRequirementSelection(selectionId);
      await refreshActiveTender(activeTender.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to remove selection."
      );
    } finally {
      setBusyKey(null);
    }
  }

  // =====================================================================
  // Active Tender Unified Workspace View (Same for All Tender Types)
  // =====================================================================
  if (activeTender) {
    const totalBoqs = activeTender.requirements.length;
    const fullyMappedBoqs = activeTender.requirements.filter(
      (r) => r.selection_summary?.is_fully_mapped
    ).length;

    return (
      <div className="space-y-6 sm:space-y-8">
        {/* Back & Tender Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setActiveTender(null);
                setShowAddBoq(false);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Tenders
            </button>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="font-mono text-xs text-gold-dark font-semibold">
                {activeTender.tender_number}
              </span>
              <span className="tag">
                {activeTender.tender_type}
                {activeTender.tender_type_display
                  ? ` · ${activeTender.tender_type_display}`
                  : ""}
              </span>
              <span
                className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${tenderStatusBadgeTone(
                  activeTender.status
                )}`}
              >
                {activeTender.status_display ?? activeTender.status}
              </span>
              {totalBoqs > 0 && (
                <span className="tag">
                  {fullyMappedBoqs} / {totalBoqs} BOQ Mapped
                </span>
              )}
            </div>

            <h1 className="page-title">{activeTender.title}</h1>
            <p className="text-xs sm:text-sm text-ink-soft">
              Issuing Organisation:{" "}
              <span className="font-medium text-ink">
                {activeTender.buyer_company}
              </span>
              {activeTender.buyer_location
                ? ` (${activeTender.buyer_location})`
                : activeTender.buyer_country
                  ? ` (${activeTender.buyer_country})`
                  : ""}
              {activeTender.issued_date
                ? ` · Issued: ${activeTender.issued_date}`
                : ""}
              {activeTender.deadline_date
                ? ` · Deadline: ${activeTender.deadline_date}`
                : ""}
            </p>
          </div>

          {/* Common Workflow Status Selector & Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeTender.status}
              disabled={busyKey === `status-${activeTender.id}`}
              onChange={(e) =>
                handleStatusChange(activeTender, e.target.value as TenderStatus)
              }
              className="input !w-auto text-xs"
              aria-label="Tender workflow status"
            >
              {TENDER_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  Status: {st.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => refreshActiveTender(activeTender.id)}
              className="btn-outline !px-3"
              title="Refresh tender workspace"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start justify-between gap-2 rounded-sm border border-forest/30 bg-forest-soft p-3 text-sm text-forest">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer p-0.5 text-forest/70 hover:text-forest"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Unified Workspace Tabs (Identical for All Tender Types) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex flex-wrap rounded-sm border border-line bg-paper p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveSection("documents")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                activeSection === "documents"
                  ? "bg-navy text-ivory"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <Paperclip className="h-3.5 w-3.5" />
              Tender Documents ({activeTender.documents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("boq_sourcing")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                activeSection === "boq_sourcing"
                  ? "bg-navy text-ivory"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              BOQ &amp; Selection ({totalBoqs})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("response_package")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                activeSection === "response_package"
                  ? "bg-navy text-ivory"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Submission
            </button>
          </div>

          {activeSection === "boq_sourcing" && (
            <button
              type="button"
              onClick={() => setShowAddBoq((v) => !v)}
              className="btn-gold w-full sm:w-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddBoq ? "Close BOQ Form" : "Add BOQ Requirement"}
            </button>
          )}
        </div>

        {/* TAB 1: TENDER DOCUMENTS */}
        {activeSection === "documents" && (
          <div className="card p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="section-title mt-0.5">
                Tender Documents ({activeTender.documents.length})
              </h3>
            </div>

            {activeTender.documents.length === 0 ? (
              <p className="rounded-sm border border-dashed border-line-strong bg-parchment/30 p-4 text-xs text-muted">
                No tender documents uploaded yet. Select a document type below
                and upload one or more files.
              </p>
            ) : (
              <div className="divide-y divide-line rounded-sm border border-line bg-paper">
                {activeTender.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <a
                      href={getTenderDocumentDownloadUrl(
                        activeTender.id,
                        doc.id
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 text-ink hover:text-gold-dark"
                    >
                      <Paperclip className="h-3.5 w-3.5 text-gold-dark" />
                      <span className="font-medium">
                        {doc.title || "Document"}
                      </span>
                      <span className="tag">
                        {doc.doc_type_display ?? doc.doc_type}
                      </span>
                    </a>
                    <div className="flex items-center gap-2">
                      <a
                        href={getTenderDocumentDownloadUrl(
                          activeTender.id,
                          doc.id
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-outline !px-2.5 !py-1"
                        title="View / Download"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </a>
                      <button
                        type="button"
                        disabled={busyKey === `del-doc-${doc.id}`}
                        onClick={() => handleDeleteDocument(doc.id)}
                        className="cursor-pointer p-1 text-muted hover:text-burgundy"
                        title="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleUploadDocs}
              className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-4"
            >
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as TenderDocType)}
                className="input"
              >
                {TENDER_DOC_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Optional document title"
                className="input"
              />
              <input
                type="file"
                multiple
                onChange={(e) =>
                  setDocFiles(
                    e.target.files ? Array.from(e.target.files) : []
                  )
                }
                className="input text-xs file:mr-2 file:rounded-sm file:border-0 file:bg-parchment file:px-2 file:py-1 file:text-xs file:font-medium"
              />
              <button
                type="submit"
                disabled={uploadingDocs || docFiles.length === 0}
                className="btn-primary"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploadingDocs ? "Uploading…" : "Upload File(s)"}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: TENDER REQUIREMENTS (OPTIONAL BOQ), COMPARISON & PRODUCT SELECTION */}
        {activeSection === "boq_sourcing" && (
          <div className="space-y-6">
            {/* Add BOQ Line Item Form */}
            {showAddBoq && (
              <form
                onSubmit={handleCreateBoq}
                className="card border-gold/50 p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <div>
                    <p className="eyebrow !text-gold-dark">New BOQ Line Item</p>
                    <h3 className="section-title mt-0.5">
                      Technical & Certificate Requirements
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddBoq(false)}
                    className="cursor-pointer p-1 text-muted hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="field-label">BOQ Item No. *</label>
                    <input
                      type="text"
                      required
                      value={boqNumber}
                      onChange={(e) => setBoqNumber(e.target.value)}
                      placeholder="e.g. 1.1 or BOQ-01"
                      className="input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="field-label">
                      Required Product Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={reqProductName}
                      onChange={(e) => setReqProductName(e.target.value)}
                      placeholder="e.g. Industrial Gate Valve PN16"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="field-label">Category *</label>
                    <select
                      required
                      value={reqCategoryId}
                      onChange={(e) => setReqCategoryId(e.target.value)}
                      className="input"
                    >
                      <option value="">Select category</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name} ({cat.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="field-label">Classification</label>
                    <select
                      value={reqClassificationId}
                      onChange={(e) => setReqClassificationId(e.target.value)}
                      className="input"
                    >
                      <option value="">Any classification</option>
                      {classifications.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Quantity *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={reqQuantity}
                      onChange={(e) => setReqQuantity(e.target.value)}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="field-label">UOM *</label>
                    <input
                      type="text"
                      required
                      value={reqUom}
                      onChange={(e) => setReqUom(e.target.value)}
                      placeholder="Nos / Sets / Kg / Liters"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="field-label">
                      Buyer Target Price ({activeTender.currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={reqTargetPrice}
                      onChange={(e) => setReqTargetPrice(e.target.value)}
                      placeholder="Optional unit target"
                      className="input"
                    />
                  </div>

                  <div>
                    <label className="field-label">Delivery Period</label>
                    <input
                      type="text"
                      value={reqDeliveryPeriod}
                      onChange={(e) => setReqDeliveryPeriod(e.target.value)}
                      placeholder="e.g. Within 2–3 weeks"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="field-label">Required Warranty</label>
                    <input
                      type="text"
                      value={reqWarranty}
                      onChange={(e) => setReqWarranty(e.target.value)}
                      placeholder="e.g. 24 months"
                      className="input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="field-label">Delivery Location</label>
                    <input
                      type="text"
                      value={reqDeliveryAddress}
                      onChange={(e) => setReqDeliveryAddress(e.target.value)}
                      placeholder="e.g. DEWA Jebel Ali Store, Dubai"
                      className="input"
                    />
                  </div>
                </div>

                {/* Dynamic Category Specifications & Certificates */}
                {templateLoading ? (
                  <p className="text-xs text-muted">
                    Loading category technical attributes and approval
                    templates…
                  </p>
                ) : (
                  categoryTemplate && (
                    <div className="grid grid-cols-1 gap-5 border-t border-line pt-4 lg:grid-cols-2">
                      {/* Dynamic Specs */}
                      <div className="space-y-3">
                        <p className="eyebrow">
                          Required Technical Specifications
                        </p>
                        {categoryTemplate.attributes.length === 0 ? (
                          <p className="text-xs text-muted">
                            No configured attributes for this category.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {categoryTemplate.attributes.map((attr) => {
                              const current = specValues[attr.id] ?? {
                                value: "",
                                mandatory: attr.is_required,
                              };
                              return (
                                <div
                                  key={attr.id}
                                  className="grid grid-cols-1 gap-2 rounded-sm border border-line bg-parchment/40 p-2.5 sm:grid-cols-12 sm:items-center"
                                >
                                  <div className="sm:col-span-5">
                                    <span className="text-xs font-medium text-ink">
                                      {attr.name}
                                    </span>
                                    {attr.unit && (
                                      <span className="ml-1 text-[11px] text-muted">
                                        ({attr.unit})
                                      </span>
                                    )}
                                  </div>
                                  <div className="sm:col-span-5">
                                    {attr.data_type === "dropdown" &&
                                    attr.options.length > 0 ? (
                                      <select
                                        value={current.value}
                                        onChange={(e) =>
                                          setSpecValues((prev) => ({
                                            ...prev,
                                            [attr.id]: {
                                              ...current,
                                              value: e.target.value,
                                            },
                                          }))
                                        }
                                        className="input !py-1.5 text-xs"
                                      >
                                        <option value="">Not required</option>
                                        {attr.options.map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt}
                                          </option>
                                        ))}
                                      </select>
                                    ) : attr.data_type === "boolean" ? (
                                      <select
                                        value={current.value}
                                        onChange={(e) =>
                                          setSpecValues((prev) => ({
                                            ...prev,
                                            [attr.id]: {
                                              ...current,
                                              value: e.target.value,
                                            },
                                          }))
                                        }
                                        className="input !py-1.5 text-xs"
                                      >
                                        <option value="">Not required</option>
                                        <option value="Yes">Yes</option>
                                        <option value="No">No</option>
                                      </select>
                                    ) : (
                                      <input
                                        type="text"
                                        value={current.value}
                                        onChange={(e) =>
                                          setSpecValues((prev) => ({
                                            ...prev,
                                            [attr.id]: {
                                              ...current,
                                              value: e.target.value,
                                            },
                                          }))
                                        }
                                        placeholder={
                                          attr.options.length > 0
                                            ? attr.options.join(", ")
                                            : "Required value"
                                        }
                                        className="input !py-1.5 text-xs"
                                      />
                                    )}
                                  </div>
                                  <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-soft sm:col-span-2">
                                    <input
                                      type="checkbox"
                                      checked={current.mandatory}
                                      onChange={(e) =>
                                        setSpecValues((prev) => ({
                                          ...prev,
                                          [attr.id]: {
                                            ...current,
                                            mandatory: e.target.checked,
                                          },
                                        }))
                                      }
                                    />
                                    Req.
                                  </label>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Dynamic Certificates */}
                      <div className="space-y-3">
                        <p className="eyebrow">
                          Required Approvals & Certificates
                        </p>
                        {categoryTemplate.certificates.length > 0 && (
                          <div className="space-y-2">
                            {categoryTemplate.certificates.map((cert) => (
                              <label
                                key={cert.id}
                                className="flex cursor-pointer items-center justify-between rounded-sm border border-line bg-parchment/40 px-3 py-2 text-xs"
                              >
                                <span className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selectedCertIds[cert.id])}
                                    onChange={(e) =>
                                      setSelectedCertIds((prev) => ({
                                        ...prev,
                                        [cert.id]: e.target.checked,
                                      }))
                                    }
                                  />
                                  <span className="font-medium text-ink">
                                    {cert.approval_code || cert.name}
                                  </span>
                                  {cert.authority_name && (
                                    <span className="text-muted">
                                      — {cert.authority_name}
                                    </span>
                                  )}
                                </span>
                                {cert.is_mandatory && (
                                  <span className="tag !text-[9px]">
                                    Category Mandatory
                                  </span>
                                )}
                              </label>
                            ))}
                          </div>
                        )}

                        {/* Custom Certificate Input */}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customCertName}
                            onChange={(e) => setCustomCertName(e.target.value)}
                            placeholder="Add custom certificate (e.g. API 6D, WRAS)"
                            className="input text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomCert}
                            className="btn-outline shrink-0"
                          >
                            Add
                          </button>
                        </div>

                        {customCerts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {customCerts.map((c) => (
                              <span
                                key={c.name}
                                className="inline-flex items-center gap-1 rounded-sm border border-gold/40 bg-gold-soft px-2 py-0.5 text-xs text-gold-dark"
                              >
                                {c.name}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCustomCerts((prev) =>
                                      prev.filter((item) => item.name !== c.name)
                                    )
                                  }
                                  className="cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        <div>
                          <label className="field-label">
                            Standards / Compliance Notes
                          </label>
                          <textarea
                            rows={2}
                            value={reqStandardsNotes}
                            onChange={(e) =>
                              setReqStandardsNotes(e.target.value)
                            }
                            placeholder="ASTM / ASME / BS / ISO standard notes…"
                            className="input text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )
                )}

                <div className="flex justify-end gap-2 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAddBoq(false)}
                    className="btn-outline"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingBoq}
                    className="btn-primary"
                  >
                    {creatingBoq ? "Saving BOQ…" : "Save BOQ Line Item"}
                  </button>
                </div>
              </form>
            )}

            {/* BOQ Requirements List */}
            {activeTender.requirements.length === 0 ? (
              <div className="card px-6 py-14 text-center">
                <span className="gold-rule mx-auto block" />
                <h3 className="section-title mt-5">No BOQ line items yet</h3>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-soft">
                  Add BOQ line items from the buyer&apos;s tender document, then
                  click Compare Products to evaluate active catalogue products
                  against each requirement.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddBoq(true)}
                  className="btn-primary mt-6"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add First BOQ Item
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {activeTender.requirements.map((req) => {
                  const summary = req.selection_summary;
                  const isFullyMapped = Boolean(summary?.is_fully_mapped);
                  const isPartiallyMapped = Boolean(
                    summary?.is_partially_mapped
                  );

                  return (
                    <div key={req.id} className="card overflow-hidden">
                      {/* BOQ Requirement Header & Compare Action */}
                      <div className="flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-sm bg-navy px-2 py-0.5 font-mono text-xs font-semibold text-ivory">
                              BOQ {req.boq_number}
                            </span>
                            {req.category_name && (
                              <span className="tag">{req.category_name}</span>
                            )}
                            {req.classification_name && (
                              <span className="tag">
                                {req.classification_name}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                                isFullyMapped
                                  ? "border-forest/30 bg-forest-soft text-forest"
                                  : isPartiallyMapped
                                    ? "border-gold/40 bg-gold-soft text-gold-dark"
                                    : "border-line bg-parchment text-muted"
                              }`}
                            >
                              {isFullyMapped
                                ? `Mapped (${summary?.selected_quantity} / ${req.quantity} ${req.uom})`
                                : isPartiallyMapped
                                  ? `Partially Mapped (${summary?.selected_quantity} / ${req.quantity} ${req.uom})`
                                  : `Unmapped (0 / ${req.quantity} ${req.uom})`}
                            </span>
                          </div>

                          <h3 className="font-serif text-lg text-ink">
                            {req.required_product_name}
                          </h3>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
                            <span>
                              Required:{" "}
                              <strong className="text-ink">
                                {req.quantity} {req.uom}
                              </strong>
                            </span>
                            {req.buyer_target_price && (
                              <span>
                                Buyer Target Price:{" "}
                                <strong className="text-ink">
                                  {activeTender.currency}{" "}
                                  {req.buyer_target_price}
                                </strong>
                              </span>
                            )}
                            {req.delivery_period && (
                              <span>Delivery: {req.delivery_period}</span>
                            )}
                            {req.warranty && (
                              <span>Warranty: {req.warranty}</span>
                            )}
                            {req.delivery_address && (
                              <span>Location: {req.delivery_address}</span>
                            )}
                          </div>

                          {/* Technical Specifications & Required Certificates */}
                          {(req.specifications.length > 0 ||
                            req.certificates.length > 0) && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {req.specifications.map((sp, idx) => (
                                <span
                                  key={sp.id ?? idx}
                                  className="rounded-sm border border-line bg-parchment/70 px-2 py-0.5 text-[11px] text-ink-soft"
                                >
                                  {sp.attribute_name}:{" "}
                                  <strong className="text-ink">
                                    {sp.value_text}
                                    {sp.unit ? ` ${sp.unit}` : ""}
                                  </strong>
                                </span>
                              ))}
                              {req.certificates.map((ct, idx) => (
                                <span
                                  key={ct.id ?? idx}
                                  className="rounded-sm border border-gold/30 bg-gold-soft/70 px-2 py-0.5 text-[11px] text-gold-dark"
                                >
                                  Cert: {ct.certificate_name}
                                </span>
                              ))}
                            </div>
                          )}

                          {req.standards_notes && (
                            <p className="text-xs text-muted pt-0.5">
                              Standards: {req.standards_notes}
                            </p>
                          )}
                        </div>

                        {/* BOQ Row Actions: Compare Products + Delete */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onCompareRequirement(activeTender.id, req.id)
                            }
                            className="btn-gold flex-1 sm:flex-initial"
                          >
                            <Scale className="h-3.5 w-3.5" />
                            Compare Products
                          </button>

                          <button
                            type="button"
                            disabled={busyKey === `del-req-${req.id}`}
                            onClick={() => handleDeleteBoq(req)}
                            className="btn-outline !px-3 hover:!border-burgundy hover:!text-burgundy"
                            title="Delete BOQ line item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Selected Products & Allocated Quantities */}
                      <div className="border-t border-line bg-parchment/30 px-4 py-3.5 sm:px-5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="eyebrow">
                            Selected ({summary?.selected_quantity ?? "0"}{" "}
                            / {req.quantity} {req.uom})
                          </p>
                          <span className="text-xs text-ink-soft">
                            Remaining:{" "}
                            <strong className="text-ink">
                              {summary?.remaining_quantity ?? req.quantity}{" "}
                              {req.uom}
                            </strong>
                          </span>
                        </div>

                        {req.selections.length === 0 ? (
                          <p className="text-xs text-muted">
                            No product selected yet.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {req.selections.map((sel) => (
                              <div
                                key={sel.id}
                                className="rounded-sm border border-forest/30 bg-paper p-3 text-xs"
                              >
                                {editingSelectionId === sel.id ? (
                                  <form
                                    onSubmit={(e) =>
                                      handleUpdateSelection(e, sel.id)
                                    }
                                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                                  >
                                    <span className="font-mono font-semibold text-ink">
                                      {sel.product_sku}
                                    </span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0.01"
                                      required
                                      value={editSelQty}
                                      onChange={(e) =>
                                        setEditSelQty(e.target.value)
                                      }
                                      className="input sm:!w-32 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editSelNotes}
                                      onChange={(e) =>
                                        setEditSelNotes(e.target.value)
                                      }
                                      placeholder="Selection notes"
                                      className="input flex-1 text-xs"
                                    />
                                    <div className="flex gap-1.5">
                                      <button
                                        type="submit"
                                        disabled={
                                          busyKey === `sel-upd-${sel.id}`
                                        }
                                        className="btn-primary !py-1.5"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingSelectionId(null)
                                        }
                                        className="btn-outline !py-1.5"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                      <span className="font-mono font-semibold text-forest">
                                        {sel.product_sku}
                                      </span>{" "}
                                      —{" "}
                                      <span className="font-medium text-ink">
                                        {sel.product_name}
                                      </span>
                                      <span className="ml-2 rounded-sm bg-forest-soft px-2 py-0.5 font-semibold text-forest">
                                        {sel.selected_quantity} {req.uom}
                                      </span>
                                      {sel.supplier_name && (
                                        <span className="ml-2 text-ink-soft">
                                          · Offer: {sel.supplier_name}
                                          {sel.offer_unit_price
                                            ? ` (${sel.offer_currency ?? ""} ${sel.offer_unit_price})`
                                            : ""}
                                        </span>
                                      )}
                                      {sel.compliance_notes && (
                                        <p className="mt-1 text-ink-soft">
                                          Notes: {sel.compliance_notes}
                                        </p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => startEditSelection(sel)}
                                        className="btn-outline !px-2.5 !py-1"
                                      >
                                        <Pencil className="h-3 w-3" />
                                        Edit Qty
                                      </button>
                                      <button
                                        type="button"
                                        disabled={
                                          busyKey === `sel-del-${sel.id}`
                                        }
                                        onClick={() =>
                                          handleDeleteSelection(sel.id)
                                        }
                                        className="btn-outline !px-2.5 !py-1 hover:!border-burgundy hover:!text-burgundy"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DOCUMENT SUBMISSION (Simplified Response Package) */}
        {activeSection === "response_package" && (
          <div className="space-y-6">
            {packageLoading || !responsePackage ? (
              <div className="card p-12 text-center">
                <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
                <p className="text-sm text-muted">
                  Loading document submission package…
                </p>
              </div>
            ) : (
              <>
                {/* Selected Products & BOQ Summary (when BOQ items exist) */}
                {responsePackage.compliance_sheet.total_boq_items > 0 && (
                  <div className="card overflow-hidden">
                    <div className="border-b border-line bg-parchment px-5 py-3.5">
                      <p className="eyebrow">Step 4 · Selected Products</p>
                      <h3 className="section-title">
                        BOQ Selection Summary (
                        {responsePackage.compliance_sheet.mapped_boq_items} /{" "}
                        {responsePackage.compliance_sheet.total_boq_items}{" "}
                        Mapped)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-line bg-parchment/50">
                            <th className="px-4 py-3 font-semibold uppercase tracking-[0.1em] text-muted">
                              BOQ
                            </th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-[0.1em] text-muted">
                              Required Product
                            </th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-[0.1em] text-muted">
                              Req. Qty
                            </th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-[0.1em] text-muted">
                              Selected Product &amp; Offer
                            </th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-[0.1em] text-muted">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {responsePackage.compliance_sheet.items.map((row) => (
                            <tr key={row.requirement_id}>
                              <td className="px-4 py-3 font-mono font-semibold text-ink align-top">
                                {row.boq_number}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <p className="font-medium text-ink">
                                  {row.required_product_name}
                                </p>
                                <p className="text-muted">{row.category}</p>
                              </td>
                              <td className="px-4 py-3 font-mono text-ink align-top whitespace-nowrap">
                                {row.quantity} {row.uom}
                              </td>
                              <td className="px-4 py-3 align-top">
                                {row.selections.length === 0 ? (
                                  <span className="italic text-muted">
                                    None selected
                                  </span>
                                ) : (
                                  <div className="space-y-1">
                                    {row.selections.map((sel) => (
                                      <div key={sel.selection_id}>
                                        <span className="font-mono font-semibold text-ink">
                                          {sel.product_sku}
                                        </span>{" "}
                                        — {sel.product_name}{" "}
                                        <span className="font-semibold text-forest">
                                          ({sel.selected_quantity} {row.uom})
                                        </span>
                                        {sel.supplier_name && (
                                          <span className="text-muted">
                                            {" "}
                                            · {sel.supplier_name}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <span
                                  className={`inline-flex rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                                    row.is_mapped
                                      ? "border-forest/30 bg-forest-soft text-forest"
                                      : row.has_selections
                                        ? "border-gold/40 bg-gold-soft text-gold-dark"
                                        : "border-burgundy/30 bg-burgundy-soft text-burgundy"
                                  }`}
                                >
                                  {row.is_mapped
                                    ? "Complete"
                                    : row.has_selections
                                      ? "Partial"
                                      : "Pending"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Product Certificates & Datasheets + Final Quotation / Submission Uploads */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Selected Product Certificates & Datasheets */}
                  <div className="card p-5 space-y-4">
                    <div>
                      <p className="eyebrow">Selected Product Documents</p>
                      <h3 className="section-title">
                        Certificates &amp; Technical Datasheets
                      </h3>
                    </div>

                    {responsePackage.product_certificates.length === 0 &&
                    responsePackage.product_documents.length === 0 ? (
                      <p className="text-xs text-muted">
                        No certificates or technical datasheets attached to
                        selected products yet.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {responsePackage.product_certificates.map((cert) => (
                          <div
                            key={`cert-${cert.id}`}
                            className="flex items-center justify-between rounded-sm border border-line bg-parchment/40 px-3 py-2"
                          >
                            <div>
                              <span className="font-mono text-muted">
                                {cert.product_sku}
                              </span>{" "}
                              ·{" "}
                              <strong className="text-ink">
                                {cert.certificate_name}
                              </strong>{" "}
                              ({cert.certificate_number})
                            </div>
                            {cert.file_url && (
                              <a
                                href={cert.file_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-gold-dark hover:underline"
                              >
                                Download <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ))}
                        {responsePackage.product_documents.map((doc) => (
                          <div
                            key={`doc-${doc.id}`}
                            className="flex items-center justify-between rounded-sm border border-line bg-paper px-3 py-2"
                          >
                            <div>
                              <span className="font-mono text-muted">
                                {doc.product_sku}
                              </span>{" "}
                              ·{" "}
                              <strong className="text-ink">{doc.title}</strong>{" "}
                              <span className="text-muted">
                                ({doc.document_type_display})
                              </span>
                            </div>
                            {doc.file_url && (
                              <a
                                href={doc.file_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-gold-dark hover:underline"
                              >
                                Download <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Final Quotation & Submission Documents */}
                  <div className="card p-5 space-y-4">
                    <div>
                      <p className="eyebrow">Step 5 · Manual Portal Upload</p>
                      <h3 className="section-title">
                        Final Quotation &amp; Submission Documents
                      </h3>
                      <p className="mt-1 text-xs text-ink-soft">
                        Attach your final quotation and submission package files
                        for manual upload to the buyer portal.
                      </p>
                    </div>

                    {(responsePackage.submission_documents ?? []).length >
                      0 && (
                      <div className="divide-y divide-line rounded-sm border border-line bg-paper text-xs">
                        {(responsePackage.submission_documents ?? []).map(
                          (doc) => (
                            <div
                              key={doc.id}
                              className="flex items-center justify-between gap-2 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-ink">
                                  {doc.title || "Submission File"}
                                </span>{" "}
                                <span className="tag ml-1">
                                  {doc.doc_type_display}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <a
                                  href={getTenderDocumentDownloadUrl(
                                    activeTender.id,
                                    doc.id
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-gold-dark hover:underline"
                                >
                                  <Download className="h-3 w-3" />
                                  Download
                                </a>
                                <button
                                  type="button"
                                  disabled={busyKey === `del-doc-${doc.id}`}
                                  onClick={() => handleDeleteDocument(doc.id)}
                                  className="cursor-pointer p-1 text-muted hover:text-burgundy"
                                  title="Delete document"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    <form
                      onSubmit={handleUploadSubmissionDocs}
                      className="space-y-2.5 border-t border-line pt-3"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          value={subDocType}
                          onChange={(e) =>
                            setSubDocType(e.target.value as TenderDocType)
                          }
                          className="input text-xs"
                        >
                          {SUBMISSION_DOC_TYPES.map((st) => (
                            <option key={st.value} value={st.value}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={subDocTitle}
                          onChange={(e) => setSubDocTitle(e.target.value)}
                          placeholder="Document title"
                          className="input text-xs"
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="file"
                          multiple
                          onChange={(e) =>
                            setSubDocFiles(
                              e.target.files ? Array.from(e.target.files) : []
                            )
                          }
                          className="input flex-1 text-xs file:mr-2 file:rounded-sm file:border-0 file:bg-parchment file:px-2 file:py-1 file:text-xs file:font-medium"
                        />
                        <button
                          type="submit"
                          disabled={uploadingSubDocs || subDocFiles.length === 0}
                          className="btn-primary shrink-0"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingSubDocs ? "Uploading…" : "Attach"}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // =====================================================================
  // Tenders Master List & Create View
  // =====================================================================
  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Buyer RFQ / RFP & BOQ Sourcing</p>
          <h1 className="page-title mt-1.5 sm:mt-2">Tenders</h1>
          <p className="mt-1.5 text-sm text-ink-soft">
            Manage buyer portal tenders, configure BOQ line-item requirements,
            compare shortlisted candidates, and prepare compliance packages.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!showCreateTender) {
              resetCreateTenderForm();
            }
            setShowCreateTender((v) => !v);
          }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          {showCreateTender ? "Close Form" : "New Tender"}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start justify-between gap-2 rounded-sm border border-forest/30 bg-forest-soft p-3 text-sm text-forest">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer p-0.5 text-forest/70 hover:text-forest"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Create Tender Collapsible Card */}
      {showCreateTender && (
        <div className="card border-gold/50 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <p className="eyebrow !text-gold-dark">
                Section A · Basic Information
              </p>
              <h3 className="section-title mt-0.5">New Tender Registration</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateTender(false)}
              className="cursor-pointer p-1 text-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {portals.length === 0 ? (
            <div className="rounded-sm border border-gold/40 bg-gold-soft p-4 text-sm text-gold-dark flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>
                You need at least one registered Buyer Portal (Issuing
                Organisation) before creating a tender.
              </span>
              <button
                type="button"
                onClick={onGoToPortals}
                className="btn-primary shrink-0"
              >
                Open Buyer Portals
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateTender} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="field-label">Tender Title *</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Supply of High-Pressure Gate Valves & Spare Parts"
                    className="input"
                  />
                </div>

                <div>
                  <label className="field-label">Reference Number *</label>
                  <input
                    type="text"
                    required
                    value={newTenderNumber}
                    onChange={(e) => setNewTenderNumber(e.target.value)}
                    placeholder="e.g. DEWA-RFQ-2026-104"
                    className="input"
                  />
                </div>

                <div>
                  <label className="field-label">Tender Type *</label>
                  <select
                    value={newTenderType}
                    onChange={(e) =>
                      setNewTenderType(e.target.value as TenderType)
                    }
                    className="input"
                  >
                    {TENDER_TYPES.map((tt) => (
                      <option key={tt.value} value={tt.value}>
                        {tt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">
                    Issuing Organisation (Buyer Portal) *
                  </label>
                  <select
                    required
                    value={newPortalId}
                    onChange={(e) => setNewPortalId(e.target.value)}
                    className="input"
                  >
                    {portals.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.buyer_company} — {p.location_display} (
                        {p.source_portal_display})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label">Country</label>
                  <input
                    type="text"
                    readOnly
                    value={
                      portals.find((p) => String(p.id) === newPortalId)
                        ?.location_display ?? ""
                    }
                    className="input bg-parchment/40 text-ink-soft"
                  />
                </div>

                <div>
                  <label className="field-label">Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) =>
                      setNewStatus(e.target.value as TenderStatus)
                    }
                    className="input"
                  >
                    {TENDER_STATUSES.filter((s) => s.value !== "submitted").map(
                      (st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="field-label">Issue Date</label>
                  <input
                    type="date"
                    value={newIssuedDate}
                    onChange={(e) => setNewIssuedDate(e.target.value)}
                    className="input"
                  />
                </div>

                <div>
                  <label className="field-label">Submission Deadline</label>
                  <input
                    type="date"
                    value={newDeadlineDate}
                    onChange={(e) => setNewDeadlineDate(e.target.value)}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Description</label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Scope summary or tender notes…"
                  className="input"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateTender(false)}
                  className="btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingTender}
                  className="btn-primary"
                >
                  {creatingTender
                    ? "Creating…"
                    : "Create & Open Tender Workspace"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search tender no, title, buyer…"
            className="input !pl-9"
          />
        </div>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="input"
        >
          <option value="">All workflow statuses</option>
          {TENDER_STATUSES.map((st) => (
            <option key={st.value} value={st.value}>
              {st.label}
            </option>
          ))}
        </select>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="input"
        >
          <option value="">All tender types</option>
          {TENDER_TYPES.map((tt) => (
            <option key={tt.value} value={tt.value}>
              {tt.label}
            </option>
          ))}
        </select>

        <select
          value={filterPortalId}
          onChange={(e) => setFilterPortalId(e.target.value)}
          className="input"
        >
          <option value="">All buyer portals</option>
          {portals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.buyer_company} ({p.source_portal_display})
            </option>
          ))}
        </select>
      </div>

      {/* Tenders List */}
      {loading ? (
        <div className="card p-14 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">Loading tenders…</p>
        </div>
      ) : tenders.length === 0 ? (
        <div className="card px-6 py-16 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No tenders found</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            Create a new tender linked to an onboarded buyer portal to manage
            BOQ technical sourcing, side-by-side compliance comparison, and
            product selection.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted">
            Showing {tenders.length} of {totalCount} tender
            {totalCount === 1 ? "" : "s"}
          </p>

          {tenders.map((tender) => {
            const boqTotal = tender.requirements.length;
            const boqMapped = tender.requirements.filter(
              (r) => r.selection_summary?.is_fully_mapped
            ).length;

            return (
              <div
                key={tender.id}
                className="card p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-gold-dark">
                      {tender.tender_number}
                    </span>
                    <span className="tag">{tender.tender_type}</span>
                    <span
                      className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${tenderStatusBadgeTone(
                        tender.status
                      )}`}
                    >
                      {tender.status_display ?? tender.status}
                    </span>
                    {boqTotal > 0 && (
                      <span className="tag">
                        {boqMapped} / {boqTotal} BOQ Mapped
                      </span>
                    )}
                    {tender.documents.length > 0 && (
                      <span className="tag">
                        {tender.documents.length} Doc
                        {tender.documents.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>

                  <h3 className="truncate font-serif text-xl text-ink">
                    {tender.title}
                  </h3>
                  <p className="text-xs text-ink-soft">
                    Buyer:{" "}
                    <strong className="text-ink">{tender.buyer_company}</strong>
                    {tender.currency ? ` · Currency: ${tender.currency}` : ""}
                    {tender.deadline_date
                      ? ` · Deadline: ${tender.deadline_date}`
                      : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openTenderWorkspace(tender)}
                    className="btn-primary flex-1 sm:flex-initial"
                  >
                    Open Tender Workspace
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `del-tender-${tender.id}`}
                    onClick={() => handleDeleteTender(tender)}
                    className="btn-outline !px-3 hover:!border-burgundy hover:!text-burgundy"
                    title="Delete tender"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
