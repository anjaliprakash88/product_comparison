"use client";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Paperclip,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  ApiError,
  createApprovalAuthority,
  createApprovalRequirement,
  createBrand,
  createCategory,
  createCategoryAttribute,
  createClassification,
  createContact,
  createCountry,
  createProduct,
  createSupplier,
  fetchApprovalAuthorities,
  fetchApprovalRequirements,
  fetchCategoryAttributes,
  fetchCountries,
  fetchProductDetail,
  fetchProducts,
  updateProduct,
  uploadProductDocument,
} from "@/lib/api";
import { USD_TO_AED_RATE, formatAmount, toUsdAndAed } from "@/lib/currency";
import {
  DOCUMENT_TYPE_OPTIONS,
  type ApprovalRequirement,
  type Brand,
  type CategoryAttribute,
  type PointOfContact,
  type Product,
  type ProductCategory,
  type ProductClassification,
  type ProductCertificateItem,
  type ProductDocumentType,
  type Supplier,
} from "@/types/api";

interface CreateProductPanelProps {
  editingProduct?: Product | null;
  categories: ProductCategory[];
  classifications: ProductClassification[];
  brands: Brand[];
  manufacturers: Supplier[];
  distributors: Supplier[];
  contacts: PointOfContact[];
  onMasterDataCreated: () => void;
  onProductCreated: (product: Product) => void;
  onCancelEdit?: () => void;
  onAuthExpired: () => void;
}

type CertState = Record<number, { enabled: boolean; certNumber: string }>;

interface CustomCertificateDraft {
  id: string;
  certificate_name: string;
  certificate_number: string;
  issued_by: string;
}

interface GeneralDocumentDraft {
  id: string;
  title: string;
  document_type: ProductDocumentType;
  file: File;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function Section({
  numeral,
  title,
  description,
  children,
}: {
  numeral: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-5 sm:gap-6 border-t border-line py-7 sm:py-10 lg:grid-cols-[260px_1fr]">
      <div>
        <p className="font-serif text-2xl text-gold">{numeral}</p>
        <h3 className="section-title mt-1">{title}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function QuickAdd({
  value,
  onChange,
  onAdd,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onAdd: () => void;
  placeholder: string;
}) {
  return (
    <div className="mt-2 flex gap-2">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input !py-1.5 !text-xs"
      />
      <button type="button" onClick={onAdd} className="btn-outline !px-3 !py-1.5">
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}

export function CreateProductPanel({
  editingProduct = null,
  categories,
  classifications,
  brands,
  manufacturers,
  distributors,
  contacts,
  onMasterDataCreated,
  onProductCreated,
  onCancelEdit,
  onAuthExpired,
}: CreateProductPanelProps) {
  const isEditMode = Boolean(editingProduct);
  const defaultCategory =
    categories.find((c) => c.code === "MECH") || categories[0];

  // Product master
  const [categoryId, setCategoryId] = useState(
    editingProduct?.category
      ? String(editingProduct.category)
      : defaultCategory?.id
        ? String(defaultCategory.id)
        : ""
  );
  const [classificationId, setClassificationId] = useState(
    editingProduct?.classification
      ? String(editingProduct.classification)
      : editingProduct
        ? ""
        : classifications[0]?.id
          ? String(classifications[0].id)
          : ""
  );
  const [name, setName] = useState(editingProduct?.name ?? "");
  const [sku, setSku] = useState(editingProduct?.sku ?? "");
  const [country, setCountry] = useState(
    editingProduct?.country_of_origin ?? "Germany"
  );
  const [unitPrice, setUnitPrice] = useState(editingProduct?.unit_price ?? "");
  const [currency, setCurrency] = useState(editingProduct?.currency ?? "USD");
  const [deliveryDays, setDeliveryDays] = useState(
    editingProduct?.delivery_days !== null &&
      editingProduct?.delivery_days !== undefined
      ? String(editingProduct.delivery_days)
      : ""
  );
  const [warrantyPeriod, setWarrantyPeriod] = useState(
    editingProduct?.warranty_period ?? (editingProduct ? "" : "24 months")
  );
  const [description, setDescription] = useState(
    editingProduct?.description ?? ""
  );

  // Specifications & inline attribute creator
  const [attributes, setAttributes] = useState<CategoryAttribute[]>([]);
  const [specValues, setSpecValues] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const sp of editingProduct?.specifications ?? []) {
      if (sp.value_text) map[sp.attribute] = sp.value_text;
    }
    return map;
  });
  const [specMultiValues, setSpecMultiValues] = useState<
    Record<number, string[]>
  >(() => {
    const map: Record<number, string[]> = {};
    for (const sp of editingProduct?.specifications ?? []) {
      if (Array.isArray(sp.value_json)) {
        map[sp.attribute] = sp.value_json.map(String);
      }
    }
    return map;
  });
  const [newAttrName, setNewAttrName] = useState("");
  const [newAttrUnit, setNewAttrUnit] = useState("");
  const [addingAttr, setAddingAttr] = useState(false);

  // Certificates (pre-configured requirements + custom certificates)
  const [requirements, setRequirements] = useState<ApprovalRequirement[]>([]);
  const [selectedCerts, setSelectedCerts] = useState<CertState>({});
  const [customCerts, setCustomCerts] = useState<CustomCertificateDraft[]>(() =>
    (editingProduct?.certificates ?? [])
      .filter((c) => !c.approval_requirement)
      .map((c, idx) => ({
        id: `existing-${c.id ?? idx}`,
        certificate_name: c.certificate_name,
        certificate_number: c.certificate_number,
        issued_by: c.issued_by ?? "",
      }))
  );
  const [customCertName, setCustomCertName] = useState("");
  const [customCertNo, setCustomCertNo] = useState("");
  const [customCertIssuer, setCustomCertIssuer] = useState("");
  const [newReqCode, setNewReqCode] = useState("");
  const [newReqName, setNewReqName] = useState("");
  const [newReqMandatory, setNewReqMandatory] = useState(true);
  const [addingReq, setAddingReq] = useState(false);

  // General Documents (Datasheet, Drawing, Brochure, Manual, SDS)
  const [stagedDocs, setStagedDocs] = useState<GeneralDocumentDraft[]>([]);
  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState<ProductDocumentType>("datasheet");
  const [docFile, setDocFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Brand, manufacturer, distributor, contact
  const [brandId, setBrandId] = useState(
    editingProduct?.brand ? String(editingProduct.brand) : ""
  );
  const [manufacturerId, setManufacturerId] = useState(
    editingProduct?.manufacturer ? String(editingProduct.manufacturer) : ""
  );
  const [distributorId, setDistributorId] = useState(
    editingProduct?.distributor ? String(editingProduct.distributor) : ""
  );
  const [contactId, setContactId] = useState(
    editingProduct?.point_of_contact
      ? String(editingProduct.point_of_contact)
      : ""
  );

  // Quick-add inputs
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newClassificationName, setNewClassificationName] = useState("");
  const [newBrandName, setNewBrandName] = useState("");
  const [newMfgName, setNewMfgName] = useState("");
  const [newDistName, setNewDistName] = useState("");
  const [newPocName, setNewPocName] = useState("");
  const [newPocEmail, setNewPocEmail] = useState("");
  const [newPocPhone, setNewPocPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Product Name Combobox + Optional "Copy specs from existing product" Draft Flow (Create mode only)
  const [nameSuggestions, setNameSuggestions] = useState<Product[]>([]);
  const [showNameDropdown, setShowNameDropdown] = useState(false);
  const [selectedExistingProduct, setSelectedExistingProduct] =
    useState<Product | null>(null);
  const [copyingSpecs, setCopyingSpecs] = useState(false);
  const [specDraftSource, setSpecDraftSource] = useState<{
    id: number;
    sku: string;
    name: string;
  } | null>(null);
  const pendingCopiedCertsRef = useRef<{
    categoryId: number;
    certificates: ProductCertificateItem[];
  } | null>(null);

  const effectiveCategoryId =
    categoryId || (defaultCategory?.id ? String(defaultCategory.id) : "");

  const selectedCategoryObj = categories.find(
    (c) => String(c.id) === String(effectiveCategoryId)
  );
  const isChemicalCategory =
    selectedCategoryObj?.code?.toUpperCase() === "CHEM" ||
    selectedCategoryObj?.name?.toLowerCase().includes("chemical");

  function toggleMultiSelectOption(attrId: number, option: string) {
    setSpecMultiValues((prev) => {
      const current = prev[attrId] || [];
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [attrId]: next };
    });
  }

  useEffect(() => {
    if (!effectiveCategoryId) return;
    let cancelled = false;
    async function loadCategoryConfig() {
      try {
        const [attrs, reqs] = await Promise.all([
          fetchCategoryAttributes(Number(effectiveCategoryId)),
          fetchApprovalRequirements(Number(effectiveCategoryId)),
        ]);
        if (cancelled) return;
        setAttributes(attrs);
        setRequirements(reqs);
        const initial: CertState = {};
        const pendingCopy = pendingCopiedCertsRef.current;
        const matchesPendingCopy =
          pendingCopy && Number(effectiveCategoryId) === pendingCopy.categoryId;
        const matchesEditingCategory =
          editingProduct &&
          Number(effectiveCategoryId) === editingProduct.category;

        for (const r of reqs) {
          if (matchesPendingCopy) {
            const copiedCert = pendingCopy.certificates.find(
              (c) => c.approval_requirement === r.id
            );
            initial[r.id] = {
              enabled: Boolean(copiedCert) || r.is_mandatory,
              certNumber: copiedCert?.certificate_number ?? "",
            };
          } else if (matchesEditingCategory) {
            const existingCert = editingProduct.certificates.find(
              (c) => c.approval_requirement === r.id
            );
            initial[r.id] = {
              enabled: Boolean(existingCert),
              certNumber: existingCert?.certificate_number ?? "",
            };
          } else {
            initial[r.id] = { enabled: r.is_mandatory, certNumber: "" };
          }
        }
        if (matchesPendingCopy) {
          pendingCopiedCertsRef.current = null;
        }
        setSelectedCerts(initial);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) onAuthExpired();
      }
    }
    loadCategoryConfig();
    return () => {
      cancelled = true;
    };
  }, [effectiveCategoryId, editingProduct, onAuthExpired]);

  // Debounced search for Product Name combobox (Create mode only)
  useEffect(() => {
    const query = name.trim();
    if (isEditMode || !showNameDropdown || query.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetchProducts({ search: query, page: 1, pageSize: 6 });
        if (!cancelled) {
          setNameSuggestions(res.results);
        }
      } catch {
        // ignore background suggestion lookup failures
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, isEditMode, showNameDropdown]);

  async function handleCopySpecsFromProduct(productId: number) {
    setCopyingSpecs(true);
    setError(null);
    try {
      const data = await fetchProductDetail(productId);
      const sameCategory = Number(effectiveCategoryId) === data.category;

      if (!sameCategory) {
        pendingCopiedCertsRef.current = {
          categoryId: data.category,
          certificates: data.certificates ?? [],
        };
        setCategoryId(String(data.category));
      }

      // Copy classification / brand / manufacturer / origin / description only if empty
      // (Never overwrite SKU, Unit Price, Distributor, or Point of Contact!)
      if (!classificationId && data.classification) {
        setClassificationId(String(data.classification));
      }
      if (!brandId && data.brand) {
        setBrandId(String(data.brand));
      }
      if (!manufacturerId && data.manufacturer) {
        setManufacturerId(String(data.manufacturer));
      }
      if (!description.trim() && data.description) {
        setDescription(data.description);
      }

      // Non-destructive merge of technical specifications (including GHS multiselect)
      setSpecValues((prev) => {
        const next: Record<number, string> = sameCategory ? { ...prev } : {};
        for (const sp of data.specifications ?? []) {
          if (sp.value_text && !next[sp.attribute]?.trim()) {
            next[sp.attribute] = sp.value_text;
          }
        }
        return next;
      });
      setSpecMultiValues((prev) => {
        const next: Record<number, string[]> = sameCategory ? { ...prev } : {};
        for (const sp of data.specifications ?? []) {
          if (
            Array.isArray(sp.value_json) &&
            sp.value_json.length > 0 &&
            (!next[sp.attribute] || next[sp.attribute].length === 0)
          ) {
            next[sp.attribute] = sp.value_json.map(String);
          }
        }
        return next;
      });

      // Non-destructive merge of certificates (category requirements + custom certs)
      if (sameCategory) {
        setSelectedCerts((prev) => {
          const next: CertState = { ...prev };
          for (const cert of data.certificates ?? []) {
            if (cert.approval_requirement) {
              const current = next[cert.approval_requirement];
              next[cert.approval_requirement] = {
                enabled: true,
                certNumber:
                  current?.certNumber?.trim() || cert.certificate_number || "",
              };
            }
          }
          return next;
        });
      }

      setCustomCerts((prev) => {
        const existingNames = new Set(
          prev.map((c) => c.certificate_name.trim().toLowerCase())
        );
        const merged = [...prev];
        for (const cert of data.certificates ?? []) {
          if (
            !cert.approval_requirement &&
            !existingNames.has(cert.certificate_name.trim().toLowerCase())
          ) {
            merged.push({
              id: `draft-${cert.id ?? Date.now()}-${Math.random()}`,
              certificate_name: cert.certificate_name,
              certificate_number: cert.certificate_number || "",
              issued_by: cert.issued_by || "",
            });
            existingNames.add(cert.certificate_name.trim().toLowerCase());
          }
        }
        return merged;
      });

      setSpecDraftSource({
        id: data.id,
        sku: data.sku,
        name: data.name,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Failed to copy specs from existing product."
      );
    } finally {
      setCopyingSpecs(false);
    }
  }

  async function handleAddSpecificationField() {
    if (!effectiveCategoryId || !newAttrName.trim()) return;
    setAddingAttr(true);
    setError(null);
    try {
      const code = newAttrName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      const created = await createCategoryAttribute(
        Number(effectiveCategoryId),
        {
          name: newAttrName.trim(),
          code: code || `attr_${Date.now()}`,
          unit: newAttrUnit.trim(),
          is_required: false,
        }
      );
      setAttributes((prev) => [...prev, created]);
      setNewAttrName("");
      setNewAttrUnit("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to add specification field."
      );
    } finally {
      setAddingAttr(false);
    }
  }

  function handleAddCustomCertificate() {
    if (!customCertName.trim()) return;
    setCustomCerts((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        certificate_name: customCertName.trim(),
        certificate_number: customCertNo.trim(),
        issued_by: customCertIssuer.trim(),
      },
    ]);
    setCustomCertName("");
    setCustomCertNo("");
    setCustomCertIssuer("");
  }

  function handleRemoveCustomCertificate(id: string) {
    setCustomCerts((prev) => prev.filter((c) => c.id !== id));
  }

  async function handleAddCategoryRequirement() {
    if (!effectiveCategoryId || !newReqCode.trim()) return;
    setAddingReq(true);
    setError(null);
    try {
      let countries = await fetchCountries();
      if (countries.length === 0) {
        countries = [await createCountry({ name: "International", code: "INT" })];
      }
      const targetCountry = countries[0];

      let authorities = await fetchApprovalAuthorities(targetCountry.id);
      if (authorities.length === 0) {
        authorities = [
          await createApprovalAuthority({
            country: targetCountry.id,
            name: "Standard Regulatory Authority",
            code: "STD",
          }),
        ];
      }
      const targetAuth = authorities[0];

      const created = await createApprovalRequirement({
        category: Number(effectiveCategoryId),
        country: targetCountry.id,
        authority: targetAuth.id,
        approval_code: newReqCode.trim(),
        name: newReqName.trim() || newReqCode.trim(),
        is_mandatory: newReqMandatory,
      });

      setRequirements((prev) => [...prev, created]);
      setSelectedCerts((prev) => ({
        ...prev,
        [created.id]: { enabled: true, certNumber: "" },
      }));
      setNewReqCode("");
      setNewReqName("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to add category certificate requirement."
      );
    } finally {
      setAddingReq(false);
    }
  }

  function handleStageDocument() {
    if (!docFile) return;
    const fallbackTitle = docFile.name.replace(/\.[^/.]+$/, "");
    setStagedDocs((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        title: docTitle.trim() || fallbackTitle || docFile.name,
        document_type: docType,
        file: docFile,
      },
    ]);
    setDocTitle("");
    setDocFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleRemoveStagedDocument(id: string) {
    setStagedDocs((prev) => prev.filter((d) => d.id !== id));
  }

  async function handleQuickAddCategory() {
    if (!newCategoryName.trim()) return;
    setError(null);
    try {
      const code = newCategoryName
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .slice(0, 12);
      const created = await createCategory({
        name: newCategoryName.trim(),
        code: code || `CAT_${Date.now()}`,
      });
      setNewCategoryName("");
      setCategoryId(String(created.id));
      onMasterDataCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add category.");
    }
  }

  async function handleQuickAddClassification() {
    if (!newClassificationName.trim()) return;
    setError(null);
    try {
      const code = newClassificationName
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .slice(0, 12);
      const created = await createClassification({
        name: newClassificationName.trim(),
        code: code || `CLS_${Date.now()}`,
      });
      setNewClassificationName("");
      setClassificationId(String(created.id));
      onMasterDataCreated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to add classification."
      );
    }
  }

  async function handleQuickAddBrand() {
    if (!newBrandName.trim()) return;
    try {
      const created = await createBrand({ name: newBrandName.trim(), country });
      setNewBrandName("");
      setBrandId(String(created.id));
      onMasterDataCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add brand.");
    }
  }

  async function handleQuickAddSupplier(type: "oem" | "distributor") {
    const rawName = type === "oem" ? newMfgName : newDistName;
    if (!rawName.trim()) return;
    try {
      const created = await createSupplier({
        supplier_name: rawName.trim(),
        supplier_type: type,
        country,
      });
      if (type === "oem") {
        setNewMfgName("");
        setManufacturerId(String(created.id));
      } else {
        setNewDistName("");
        setDistributorId(String(created.id));
      }
      onMasterDataCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add supplier.");
    }
  }

  async function handleQuickAddContact() {
    const targetSupplier = distributorId || manufacturerId;
    if (!newPocName.trim() || !targetSupplier) {
      setError("Select a distributor or manufacturer before adding a contact.");
      return;
    }
    try {
      const created = await createContact({
        supplier: Number(targetSupplier),
        name: newPocName.trim(),
        email: newPocEmail.trim(),
        phone: newPocPhone.trim(),
      });
      setNewPocName("");
      setNewPocEmail("");
      setNewPocPhone("");
      setContactId(String(created.id));
      onMasterDataCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add contact.");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!effectiveCategoryId || !name.trim() || !sku.trim()) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const specs = attributes
        .map((attr) => {
          if (attr.data_type === "multiselect") {
            const chosen = specMultiValues[attr.id] || [];
            return {
              attribute: attr.id,
              value_text: chosen.join(", "),
              value_json: chosen.length > 0 ? chosen : null,
            };
          }
          return {
            attribute: attr.id,
            value_text: (specValues[attr.id] || "").trim(),
          };
        })
        .filter((s) => s.value_text !== "");

      // Validate required multiselect fields (e.g. GHS Hazard Pictograms)
      for (const attr of attributes) {
        if (
          attr.is_required &&
          attr.data_type === "multiselect" &&
          (specMultiValues[attr.id] || []).length === 0
        ) {
          setError(`Please select at least one option for ${attr.name}.`);
          setSubmitting(false);
          return;
        }
      }

      const reqCerts: ProductCertificateItem[] = requirements
        .filter((req) => selectedCerts[req.id]?.enabled)
        .map((req) => ({
          approval_requirement: req.id,
          certificate_name: req.approval_code,
          certificate_number:
            selectedCerts[req.id]?.certNumber.trim() ||
            `${req.approval_code.replace(/\s+/g, "")}-${sku.trim()}`,
          issued_by: req.authority_name,
        }));

      // Also include any pending typed custom certificate if the user forgot to click "+"
      const allCustomDrafts = [...customCerts];
      if (customCertName.trim()) {
        allCustomDrafts.push({
          id: "pending",
          certificate_name: customCertName.trim(),
          certificate_number: customCertNo.trim(),
          issued_by: customCertIssuer.trim(),
        });
      }

      const extraCerts: ProductCertificateItem[] = allCustomDrafts.map((c) => ({
        approval_requirement: null,
        certificate_name: c.certificate_name,
        certificate_number:
          c.certificate_number ||
          `${c.certificate_name.replace(/\s+/g, "")}-${sku.trim()}`,
        issued_by: c.issued_by || "",
      }));

      // Auto-create any typed quick-add Brand / Manufacturer / Distributor / Contact / Classification
      // if the user filled the input box and clicked "Save product" without clicking "+" first.
      let resolvedClassificationId = classificationId
        ? Number(classificationId)
        : null;
      let resolvedBrandId = brandId ? Number(brandId) : null;
      let resolvedMfgId = manufacturerId ? Number(manufacturerId) : null;
      let resolvedDistId = distributorId ? Number(distributorId) : null;
      let resolvedContactId = contactId ? Number(contactId) : null;
      let createdMasterRecord = false;

      if (!resolvedClassificationId && newClassificationName.trim()) {
        const createdCls = await createClassification({
          name: newClassificationName.trim(),
          code: newClassificationName
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "_")
            .slice(0, 20),
        });
        resolvedClassificationId = createdCls.id;
        setClassificationId(String(createdCls.id));
        setNewClassificationName("");
        createdMasterRecord = true;
      }

      if (!resolvedBrandId && newBrandName.trim()) {
        const createdBrand = await createBrand({
          name: newBrandName.trim(),
          country: country.trim(),
        });
        resolvedBrandId = createdBrand.id;
        setBrandId(String(createdBrand.id));
        setNewBrandName("");
        createdMasterRecord = true;
      }

      if (!resolvedMfgId && newMfgName.trim()) {
        const createdMfg = await createSupplier({
          supplier_name: newMfgName.trim(),
          supplier_type: "oem",
          country: country.trim(),
        });
        resolvedMfgId = createdMfg.id;
        setManufacturerId(String(createdMfg.id));
        setNewMfgName("");
        createdMasterRecord = true;
      }

      if (!resolvedDistId && newDistName.trim()) {
        const createdDist = await createSupplier({
          supplier_name: newDistName.trim(),
          supplier_type: "distributor",
          country: country.trim(),
        });
        resolvedDistId = createdDist.id;
        setDistributorId(String(createdDist.id));
        setNewDistName("");
        createdMasterRecord = true;
      }

      if (!resolvedContactId && newPocName.trim()) {
        const pocSupplierId = resolvedDistId || resolvedMfgId;
        if (pocSupplierId) {
          const createdPoc = await createContact({
            supplier: pocSupplierId,
            name: newPocName.trim(),
            email: newPocEmail.trim(),
            phone: newPocPhone.trim(),
          });
          resolvedContactId = createdPoc.id;
          setContactId(String(createdPoc.id));
          setNewPocName("");
          setNewPocEmail("");
          setNewPocPhone("");
          createdMasterRecord = true;
        }
      }

      if (createdMasterRecord) {
        onMasterDataCreated();
      }

      const productPayload = {
        category: Number(effectiveCategoryId),
        classification: resolvedClassificationId,
        brand: resolvedBrandId,
        manufacturer: resolvedMfgId,
        distributor: resolvedDistId,
        point_of_contact: resolvedContactId,
        name: name.trim(),
        sku: sku.trim(),
        country_of_origin: country.trim(),
        description: description.trim(),
        unit_price: unitPrice.trim() || null,
        currency: currency.trim() || "USD",
        delivery_days: deliveryDays.trim() ? Number(deliveryDays) : null,
        warranty_period: warrantyPeriod.trim(),
        specifications: specs,
        certificates: [...reqCerts, ...extraCerts],
      };

      const saved = editingProduct
        ? await updateProduct(editingProduct.id, productPayload)
        : await createProduct(productPayload);

      // Upload any staged general documents (including any file picked but not yet clicked "+")
      const docsToUpload = [...stagedDocs];
      if (docFile) {
        const fallbackTitle = docFile.name.replace(/\.[^/.]+$/, "");
        docsToUpload.push({
          id: "pending-file",
          title: docTitle.trim() || fallbackTitle || docFile.name,
          document_type: docType,
          file: docFile,
        });
      }

      let uploadedCount = 0;
      for (const draft of docsToUpload) {
        await uploadProductDocument({
          productId: saved.id,
          title: draft.title,
          documentType: draft.document_type,
          file: draft.file,
        });
        uploadedCount += 1;
      }

      if (editingProduct) {
        setSuccessMsg(
          `${saved.sku} — ${saved.name} updated (${saved.specifications.length} specs, ${saved.certificates.length} certificates${uploadedCount > 0 ? `, +${uploadedCount} new document${uploadedCount === 1 ? "" : "s"}` : ""}).`
        );
      } else {
        setSuccessMsg(
          `${saved.sku} — ${saved.name} created (${saved.specifications.length} specs, ${saved.certificates.length} certificates, ${uploadedCount} document${uploadedCount === 1 ? "" : "s"}).`
        );
        setName("");
        setSku("");
        setUnitPrice("");
        setDeliveryDays("");
        setDescription("");
        setSpecValues({});
        setSpecMultiValues({});
        setCustomCerts([]);
        setCustomCertName("");
        setCustomCertNo("");
        setCustomCertIssuer("");
        setSelectedExistingProduct(null);
        setSpecDraftSource(null);
        setNameSuggestions([]);
      }
      setStagedDocs([]);
      setDocTitle("");
      setDocFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      onProductCreated(saved);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : editingProduct
            ? "Failed to update product."
            : "Failed to create product."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex flex-col gap-6 pb-10 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">
            {isEditMode ? `Editing ${editingProduct?.sku}` : "Product Master"}
          </p>
          <h1 className="page-title mt-2">
            {isEditMode ? "Edit Product" : "Add Product"}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-ink-soft">
            {isEditMode
              ? "Update product details, technical specifications, certificates, brand, manufacturer, distributor or point of contact."
              : "Category, classification, specifications, certificates, brand, manufacturer, distributor and point of contact."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:self-start lg:self-auto">
          {isEditMode && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="btn-outline w-full sm:w-auto"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full sm:w-auto"
          >
            {submitting
              ? isEditMode
                ? "Updating…"
                : "Saving…"
              : isEditMode
                ? "Update product"
                : "Save product"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 flex items-start gap-2.5 rounded-sm border border-burgundy/30 bg-burgundy-soft p-4 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="mb-6 flex items-start gap-2.5 rounded-sm border border-forest/30 bg-forest-soft p-4 text-sm text-forest">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* I. Product Master */}
      <Section
        numeral="I."
        title="Product details"
        description="Choose the category and classification, then enter the core product information."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="field-label">Category *</label>
            <select
              required
              value={effectiveCategoryId}
              onChange={(e) => {
                const nextId = e.target.value;
                setCategoryId(nextId);
                setSpecValues({});
                setSpecMultiValues({});
                const pickedCat = categories.find(
                  (c) => String(c.id) === nextId
                );
                if (
                  pickedCat &&
                  (pickedCat.code.toUpperCase() === "CHEM" ||
                    pickedCat.name.toLowerCase().includes("chemical"))
                ) {
                  setDocType("sds");
                } else {
                  setDocType("datasheet");
                }
              }}
              className="input"
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
            <QuickAdd
              value={newCategoryName}
              onChange={setNewCategoryName}
              onAdd={handleQuickAddCategory}
              placeholder="New category"
            />
          </div>
          <div>
            <label className="field-label">Classification</label>
            <select
              value={classificationId}
              onChange={(e) => setClassificationId(e.target.value)}
              className="input"
            >
              <option value="">Select classification</option>
              {classifications.map((cl) => (
                <option key={cl.id} value={cl.id}>
                  {cl.name}
                </option>
              ))}
            </select>
            <QuickAdd
              value={newClassificationName}
              onChange={setNewClassificationName}
              onAdd={handleQuickAddClassification}
              placeholder="New classification"
            />
          </div>
          <div className="relative">
            <label className="field-label">Product name *</label>
            <input
              type="text"
              required
              autoComplete="off"
              value={name}
              onFocus={() => {
                if (!isEditMode) setShowNameDropdown(true);
              }}
              onBlur={() => {
                setTimeout(() => setShowNameDropdown(false), 180);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                setName(nextVal);
                if (!isEditMode) {
                  setShowNameDropdown(true);
                  if (
                    selectedExistingProduct &&
                    nextVal.trim() !== selectedExistingProduct.name
                  ) {
                    setSelectedExistingProduct(null);
                  }
                  if (nextVal.trim().length < 2) {
                    setNameSuggestions([]);
                  }
                }
              }}
              placeholder="Gate Valve"
              className="input"
            />

            {!isEditMode &&
              showNameDropdown &&
              name.trim().length >= 2 &&
              nameSuggestions.length > 0 && (
                <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-sm border border-line-strong bg-paper shadow-lg divide-y divide-line">
                  <div className="bg-parchment/70 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Existing products (select to copy specs as draft)
                  </div>
                  {nameSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setName(item.name);
                        setSelectedExistingProduct(item);
                        setShowNameDropdown(false);
                      }}
                      className="flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition hover:bg-gold-soft/50"
                    >
                      <span className="text-xs font-medium text-ink">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-muted">
                        <span className="font-mono text-gold-dark">
                          {item.sku}
                        </span>{" "}
                        · {item.category_name}
                        {item.brand_name ? ` · ${item.brand_name}` : ""}
                        {item.manufacturer_name
                          ? ` · ${item.manufacturer_name}`
                          : ""}
                      </span>
                    </button>
                  ))}
                </div>
              )}
          </div>
          <div>
            <label className="field-label">Product code *</label>
            <input
              type="text"
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="GV-011"
              className="input font-mono"
            />
          </div>

          {!isEditMode && selectedExistingProduct && (
            <div className="sm:col-span-2 flex flex-col gap-3 rounded-sm border border-gold/50 bg-gold-soft/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-xs">
                <p className="font-semibold uppercase tracking-[0.1em] text-gold-dark text-[11px]">
                  Existing product selected · {selectedExistingProduct.sku}
                </p>
                <p className="mt-0.5 text-ink-soft">
                  Specs &amp; certificates were not overwritten. Copy them as an
                  editable draft, and enter your own unique Product Code (SKU),
                  Price &amp; Distributor.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={copyingSpecs}
                  onClick={() =>
                    handleCopySpecsFromProduct(selectedExistingProduct.id)
                  }
                  className="btn-gold !py-1.5"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copyingSpecs
                    ? "Copying…"
                    : "Copy specs from existing product"}
                </button>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => setSelectedExistingProduct(null)}
                  className="cursor-pointer p-1 text-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          <div>
            <label className="field-label">Country of origin</label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="field-label">Unit price</label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min={0}
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="0.00"
                className="input"
              />
              <select
                aria-label="Unit price currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="input !w-24 uppercase"
              >
                <option value="USD">USD</option>
                <option value="AED">AED</option>
              </select>
            </div>
            {(() => {
              const pair = toUsdAndAed(unitPrice, currency);
              if (!pair) {
                return (
                  <p className="mt-1 text-[11px] text-muted">
                    Rate: 1 USD = {USD_TO_AED_RATE} AED
                  </p>
                );
              }
              return (
                <p className="mt-1 text-[11px] text-gold-dark">
                  ≈{" "}
                  {currency === "AED"
                    ? `USD ${formatAmount(pair.usd)}`
                    : `AED ${formatAmount(pair.aed)}`}{" "}
                  <span className="text-muted">
                    (1 USD = {USD_TO_AED_RATE} AED)
                  </span>
                </p>
              );
            })()}
          </div>
          <div>
            <label className="field-label">Delivery (days)</label>
            <input
              type="number"
              min={0}
              value={deliveryDays}
              onChange={(e) => setDeliveryDays(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="field-label">Warranty</label>
            <input
              type="text"
              value={warrantyPeriod}
              onChange={(e) => setWarrantyPeriod(e.target.value)}
              className="input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="field-label">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input resize-none"
            />
          </div>
        </div>
      </Section>

      {/* II. Specifications (with GHS support for Chemical category) */}
      <Section
        numeral="II."
        title={
          isChemicalCategory
            ? "Technical & GHS classification"
            : "Technical specifications"
        }
        description={
          isChemicalCategory
            ? "Configure Globally Harmonized System (GHS) signal words, hazard pictograms, UN/CAS numbers and chemical properties."
            : "Fill in specification values for this category, or add a new specification field below."
        }
      >
        <div className="space-y-6">
          {specDraftSource && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-gold/50 bg-gold-soft/70 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded-sm bg-gold px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-paper">
                  Draft · Needs review
                </span>
                <span className="text-ink-soft">
                  Specs &amp; certificates copied from{" "}
                  <strong className="font-mono text-ink">
                    {specDraftSource.sku}
                  </strong>{" "}
                  — review and adjust values before saving.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSpecDraftSource(null)}
                className="cursor-pointer text-[11px] font-semibold uppercase tracking-[0.1em] text-gold-dark hover:text-ink"
              >
                Mark reviewed
              </button>
            </div>
          )}

          {isChemicalCategory && (
            <div className="flex items-start gap-3 border-l-2 border-gold bg-gold-soft/70 px-4 py-3.5 text-xs text-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" />
              <div>
                <p className="font-semibold text-gold-dark uppercase tracking-[0.1em] text-[11px]">
                  GHS — Globally Harmonized System Active
                </p>
                <p className="mt-1 text-ink-soft leading-relaxed">
                  Select the applicable UN GHS Signal Word, GHS01–GHS09 Hazard
                  Pictograms, and Hazard Classification below, and attach the
                  16-section Safety Data Sheet (SDS) in Section IV.
                </p>
              </div>
            </div>
          )}

          {attributes.length === 0 ? (
            <p className="text-sm italic text-muted">
              No specification fields configured yet — add your first field
              below.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {attributes.map((attr) => {
                const isMulti = attr.data_type === "multiselect";
                const isDropdown =
                  attr.data_type === "dropdown" &&
                  Array.isArray(attr.options) &&
                  attr.options.length > 0;

                if (isMulti && Array.isArray(attr.options) && attr.options.length > 0) {
                  const chosen = specMultiValues[attr.id] || [];
                  return (
                    <div key={attr.id} className="sm:col-span-2">
                      <label className="field-label">
                        {attr.name}
                        {attr.is_required ? " *" : ""}{" "}
                        <span className="text-muted font-normal normal-case tracking-normal">
                          ({chosen.length} selected)
                        </span>
                      </label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {attr.options.map((opt) => {
                          const active = chosen.includes(opt);
                          const [codePart, labelPart] = opt.includes(" - ")
                            ? opt.split(" - ")
                            : [null, opt];
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                toggleMultiSelectOption(attr.id, opt)
                              }
                              className={`flex cursor-pointer items-center justify-between gap-2 rounded-sm border px-3 py-2.5 text-left text-xs transition ${
                                active
                                  ? "border-gold bg-gold-soft/80 text-ink font-medium"
                                  : "border-line bg-paper text-ink-soft hover:border-line-strong"
                              }`}
                            >
                              <span className="min-w-0 truncate">
                                {codePart ? (
                                  <>
                                    <span className="font-mono text-[11px] font-semibold text-burgundy mr-1.5">
                                      {codePart}
                                    </span>
                                    <span>{labelPart}</span>
                                  </>
                                ) : (
                                  opt
                                )}
                              </span>
                              {active && (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-gold-dark"
                                  strokeWidth={2.5}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                if (isDropdown) {
                  return (
                    <div key={attr.id}>
                      <label className="field-label">
                        {attr.name}
                        {attr.unit ? ` (${attr.unit})` : ""}
                        {attr.is_required ? " *" : ""}
                      </label>
                      <select
                        required={attr.is_required}
                        value={specValues[attr.id] || ""}
                        onChange={(e) =>
                          setSpecValues((prev) => ({
                            ...prev,
                            [attr.id]: e.target.value,
                          }))
                        }
                        className="input"
                      >
                        <option value="">
                          Select {attr.name.toLowerCase()}
                        </option>
                        {attr.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }

                return (
                  <div key={attr.id}>
                    <label className="field-label">
                      {attr.name}
                      {attr.unit ? ` (${attr.unit})` : ""}
                      {attr.is_required ? " *" : ""}
                    </label>
                    <input
                      type="text"
                      required={attr.is_required}
                      value={specValues[attr.id] || ""}
                      onChange={(e) =>
                        setSpecValues((prev) => ({
                          ...prev,
                          [attr.id]: e.target.value,
                        }))
                      }
                      placeholder={`Enter ${attr.name.toLowerCase()}`}
                      className="input"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Inline Add New Specification Attribute */}
          <div className="rounded-sm border border-line bg-parchment/50 p-4">
            <p className="eyebrow mb-3">Add new specification field to category</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newAttrName}
                onChange={(e) => setNewAttrName(e.target.value)}
                placeholder="Field name (e.g. Material, Purity, Voltage)"
                className="input !py-1.5 !text-xs sm:flex-1"
              />
              <input
                type="text"
                value={newAttrUnit}
                onChange={(e) => setNewAttrUnit(e.target.value)}
                placeholder="Unit (optional, e.g. PSI, %, V)"
                className="input !py-1.5 !text-xs sm:!w-48"
              />
              <button
                type="button"
                disabled={addingAttr || !newAttrName.trim()}
                onClick={handleAddSpecificationField}
                className="btn-outline shrink-0 !py-1.5"
              >
                <Plus className="h-3 w-3" />
                {addingAttr ? "Adding…" : "Add field"}
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* III. Certificates */}
      <Section
        numeral="III."
        title="Certificates"
        description="Select category certificates or attach any custom certificate (API 6D, ISO 9001, SDS, CE, etc.)."
      >
        <div className="space-y-6">
          {requirements.length > 0 && (
            <div className="divide-y divide-line border-y border-line">
              {requirements.map((req) => {
                const state = selectedCerts[req.id] || {
                  enabled: false,
                  certNumber: "",
                };
                return (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <label className="flex cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={state.enabled}
                        onChange={(e) =>
                          setSelectedCerts((prev) => ({
                            ...prev,
                            [req.id]: { ...state, enabled: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-navy"
                      />
                      <span className="text-sm text-ink">
                        {req.approval_code}
                        <span className="ml-2 text-xs text-muted">
                          {req.name}
                        </span>
                      </span>
                      {req.is_mandatory && (
                        <span className="tag !text-gold-dark">Mandatory</span>
                      )}
                    </label>
                    {state.enabled && (
                      <input
                        type="text"
                        value={state.certNumber}
                        onChange={(e) =>
                          setSelectedCerts((prev) => ({
                            ...prev,
                            [req.id]: { ...state, certNumber: e.target.value },
                          }))
                        }
                        placeholder="Certificate no. (auto if blank)"
                        className="input font-mono !text-xs sm:!w-56"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Added Custom Certificates List */}
          {customCerts.length > 0 && (
            <div className="divide-y divide-line rounded-sm border border-line bg-paper">
              {customCerts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-ink">
                      {c.certificate_name}
                    </span>
                    {c.certificate_number && (
                      <span className="ml-2 font-mono text-muted">
                        #{c.certificate_number}
                      </span>
                    )}
                    {c.issued_by && (
                      <span className="ml-2 text-ink-soft">
                        · {c.issued_by}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomCertificate(c.id)}
                    className="cursor-pointer text-muted hover:text-burgundy"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Inline Add Custom Certificate */}
          <div className="rounded-sm border border-line bg-parchment/50 p-4">
            <p className="eyebrow mb-3">Add custom certificate</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={customCertName}
                onChange={(e) => setCustomCertName(e.target.value)}
                placeholder="Certificate (e.g. API 6D, SDS)"
                className="input !py-1.5 !text-xs"
              />
              <input
                type="text"
                value={customCertNo}
                onChange={(e) => setCustomCertNo(e.target.value)}
                placeholder="Certificate no."
                className="input font-mono !py-1.5 !text-xs"
              />
              <input
                type="text"
                value={customCertIssuer}
                onChange={(e) => setCustomCertIssuer(e.target.value)}
                placeholder="Issued by (optional)"
                className="input !py-1.5 !text-xs"
              />
              <button
                type="button"
                disabled={!customCertName.trim()}
                onClick={handleAddCustomCertificate}
                className="btn-outline !py-1.5"
              >
                <Plus className="h-3 w-3" />
                Add certificate
              </button>
            </div>
          </div>

          {/* Inline Add Category-Wide Certificate Requirement */}
          <div className="rounded-sm border border-line bg-parchment/50 p-4">
            <p className="eyebrow mb-3">
              Define new category certificate requirement
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={newReqCode}
                onChange={(e) => setNewReqCode(e.target.value)}
                placeholder="Code (e.g. ATEX, API 6D)"
                className="input !py-1.5 !text-xs"
              />
              <input
                type="text"
                value={newReqName}
                onChange={(e) => setNewReqName(e.target.value)}
                placeholder="Requirement title"
                className="input !py-1.5 !text-xs"
              />
              <label className="flex cursor-pointer items-center gap-2 px-2 text-xs text-ink-soft">
                <input
                  type="checkbox"
                  checked={newReqMandatory}
                  onChange={(e) => setNewReqMandatory(e.target.checked)}
                  className="h-4 w-4 accent-navy"
                />
                Mandatory for category
              </label>
              <button
                type="button"
                disabled={addingReq || !newReqCode.trim()}
                onClick={handleAddCategoryRequirement}
                className="btn-outline !py-1.5"
              >
                <Plus className="h-3 w-3" />
                {addingReq ? "Saving…" : "Save requirement"}
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* IV. General Documents */}
      <Section
        numeral="IV."
        title="General documents"
        description="Attach product datasheets, technical drawings, brochures, manuals or safety data sheets (PDF, image, DOCX, etc.)."
      >
        <div className="space-y-5">
          {stagedDocs.length > 0 && (
            <div className="divide-y divide-line rounded-sm border border-line bg-paper">
              {stagedDocs.map((doc) => {
                const typeLabel =
                  DOCUMENT_TYPE_OPTIONS.find(
                    (o) => o.value === doc.document_type
                  )?.label || doc.document_type;
                return (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-gold-dark" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink truncate">
                            {doc.title}
                          </span>
                          <span className="tag">{typeLabel}</span>
                        </div>
                        <p className="text-[11px] text-muted truncate mt-0.5">
                          {doc.file.name} · {formatFileSize(doc.file.size)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStagedDocument(doc.id)}
                      className="cursor-pointer p-1 text-muted hover:text-burgundy"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-sm border border-line bg-parchment/50 p-4 space-y-3">
            <p className="eyebrow">Attach product document</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={docType}
                onChange={(e) =>
                  setDocType(e.target.value as ProductDocumentType)
                }
                className="input !py-1.5 !text-xs"
              >
                {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Document title (auto from file if blank)"
                className="input !py-1.5 !text-xs"
              />

              <label className="btn-outline !py-1.5 justify-start overflow-hidden">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-gold-dark" />
                <span className="truncate normal-case tracking-normal font-normal text-xs">
                  {docFile ? docFile.name : "Choose file…"}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] ?? null;
                    setDocFile(picked);
                    if (picked && !docTitle.trim()) {
                      setDocTitle(picked.name.replace(/\.[^/.]+$/, ""));
                    }
                  }}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={!docFile}
                onClick={handleStageDocument}
                className="btn-outline !py-1.5"
              >
                <Plus className="h-3 w-3" />
                Add document
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* V. Brand & Suppliers */}
      <Section
        numeral="V."
        title="Brand & suppliers"
        description="Link the brand, manufacturer, distributor and point of contact. Add new entries inline."
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <label className="field-label">Brand</label>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="input"
            >
              <option value="">Select brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <QuickAdd
              value={newBrandName}
              onChange={setNewBrandName}
              onAdd={handleQuickAddBrand}
              placeholder="New brand"
            />
          </div>
          <div>
            <label className="field-label">Manufacturer</label>
            <select
              value={manufacturerId}
              onChange={(e) => setManufacturerId(e.target.value)}
              className="input"
            >
              <option value="">Select manufacturer</option>
              {manufacturers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.supplier_name}
                </option>
              ))}
            </select>
            <QuickAdd
              value={newMfgName}
              onChange={setNewMfgName}
              onAdd={() => handleQuickAddSupplier("oem")}
              placeholder="New manufacturer"
            />
          </div>
          <div>
            <label className="field-label">Distributor</label>
            <select
              value={distributorId}
              onChange={(e) => setDistributorId(e.target.value)}
              className="input"
            >
              <option value="">Select distributor</option>
              {distributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.supplier_name}
                </option>
              ))}
            </select>
            <QuickAdd
              value={newDistName}
              onChange={setNewDistName}
              onAdd={() => handleQuickAddSupplier("distributor")}
              placeholder="New distributor"
            />
          </div>
        </div>

        <div className="mt-8 border-t border-line pt-6">
          <label className="field-label">Point of contact</label>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <select
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
              className="input"
            >
              <option value="">Select contact</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.supplier_name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={newPocName}
                onChange={(e) => setNewPocName(e.target.value)}
                placeholder="Name"
                className="input !py-1.5 !text-xs"
              />
              <input
                type="email"
                value={newPocEmail}
                onChange={(e) => setNewPocEmail(e.target.value)}
                placeholder="Email"
                className="input !py-1.5 !text-xs"
              />
              <input
                type="text"
                value={newPocPhone}
                onChange={(e) => setNewPocPhone(e.target.value)}
                placeholder="Phone"
                className="input !py-1.5 !text-xs"
              />
              <button
                type="button"
                onClick={handleQuickAddContact}
                className="btn-outline !py-1.5"
              >
                <Plus className="h-3 w-3" />
                Add contact
              </button>
            </div>
          </div>
        </div>
      </Section>

      <div className="flex justify-end gap-3 border-t border-line pt-6 sm:pt-8">
        {isEditMode && onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="btn-outline w-full sm:w-auto !px-6 !py-3"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full sm:w-auto !px-8 !py-3"
        >
          {submitting
            ? isEditMode
              ? "Updating…"
              : "Saving…"
            : isEditMode
              ? "Update product"
              : "Save product"}
        </button>
      </div>
    </form>
  );
}
