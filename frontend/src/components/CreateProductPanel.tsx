"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import {
  ApiError,
  createBrand,
  createCategoryAttribute,
  createContact,
  createProduct,
  createSupplier,
  fetchApprovalRequirements,
  fetchCategoryAttributes,
} from "@/lib/api";
import type {
  ApprovalRequirement,
  Brand,
  CategoryAttribute,
  PointOfContact,
  Product,
  ProductCategory,
  ProductClassification,
  ProductCertificateItem,
  Supplier,
} from "@/types/api";

interface CreateProductPanelProps {
  categories: ProductCategory[];
  classifications: ProductClassification[];
  brands: Brand[];
  manufacturers: Supplier[];
  distributors: Supplier[];
  contacts: PointOfContact[];
  onMasterDataCreated: () => void;
  onProductCreated: (product: Product) => void;
  onAuthExpired: () => void;
}

type CertState = Record<number, { enabled: boolean; certNumber: string }>;

interface CustomCertificateDraft {
  id: string;
  certificate_name: string;
  certificate_number: string;
  issued_by: string;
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
  categories,
  classifications,
  brands,
  manufacturers,
  distributors,
  contacts,
  onMasterDataCreated,
  onProductCreated,
  onAuthExpired,
}: CreateProductPanelProps) {
  const defaultCategory =
    categories.find((c) => c.code === "MECH") || categories[0];

  // Product master
  const [categoryId, setCategoryId] = useState(
    defaultCategory?.id ? String(defaultCategory.id) : ""
  );
  const [classificationId, setClassificationId] = useState(
    classifications[0]?.id ? String(classifications[0].id) : ""
  );
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [country, setCountry] = useState("Germany");
  const [unitPrice, setUnitPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [deliveryDays, setDeliveryDays] = useState("");
  const [warrantyPeriod, setWarrantyPeriod] = useState("24 months");
  const [description, setDescription] = useState("");

  // Specifications & inline attribute creator
  const [attributes, setAttributes] = useState<CategoryAttribute[]>([]);
  const [specValues, setSpecValues] = useState<Record<number, string>>({});
  const [newAttrName, setNewAttrName] = useState("");
  const [newAttrUnit, setNewAttrUnit] = useState("");
  const [addingAttr, setAddingAttr] = useState(false);

  // Certificates (pre-configured requirements + custom certificates)
  const [requirements, setRequirements] = useState<ApprovalRequirement[]>([]);
  const [selectedCerts, setSelectedCerts] = useState<CertState>({});
  const [customCerts, setCustomCerts] = useState<CustomCertificateDraft[]>([]);
  const [customCertName, setCustomCertName] = useState("");
  const [customCertNo, setCustomCertNo] = useState("");
  const [customCertIssuer, setCustomCertIssuer] = useState("");

  // Brand, manufacturer, distributor, contact
  const [brandId, setBrandId] = useState("");
  const [manufacturerId, setManufacturerId] = useState("");
  const [distributorId, setDistributorId] = useState("");
  const [contactId, setContactId] = useState("");

  // Quick-add inputs
  const [newBrandName, setNewBrandName] = useState("");
  const [newMfgName, setNewMfgName] = useState("");
  const [newDistName, setNewDistName] = useState("");
  const [newPocName, setNewPocName] = useState("");
  const [newPocEmail, setNewPocEmail] = useState("");
  const [newPocPhone, setNewPocPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const effectiveCategoryId =
    categoryId || (defaultCategory?.id ? String(defaultCategory.id) : "");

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
        for (const r of reqs) {
          initial[r.id] = { enabled: r.is_mandatory, certNumber: "" };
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
  }, [effectiveCategoryId, onAuthExpired]);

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
        .map((attr) => ({
          attribute: attr.id,
          value_text: (specValues[attr.id] || "").trim(),
        }))
        .filter((s) => s.value_text !== "");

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

      const created = await createProduct({
        category: Number(effectiveCategoryId),
        classification: classificationId ? Number(classificationId) : null,
        brand: brandId ? Number(brandId) : null,
        manufacturer: manufacturerId ? Number(manufacturerId) : null,
        distributor: distributorId ? Number(distributorId) : null,
        point_of_contact: contactId ? Number(contactId) : null,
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
      });

      setSuccessMsg(
        `${created.sku} — ${created.name} created (${created.specifications.length} specs, ${created.certificates.length} certificates).`
      );
      setName("");
      setSku("");
      setDescription("");
      setSpecValues({});
      setCustomCerts([]);
      setCustomCertName("");
      setCustomCertNo("");
      setCustomCertIssuer("");
      onProductCreated(created);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to create product.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex flex-col gap-6 pb-10 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Product Master</p>
          <h1 className="page-title mt-2">Add Product</h1>
          <p className="mt-2 max-w-xl text-sm text-ink-soft">
            Category, classification, specifications, certificates, brand,
            manufacturer, distributor and point of contact.
          </p>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full sm:w-auto sm:self-start lg:self-auto"
        >
          {submitting ? "Saving…" : "Save product"}
        </button>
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
                setCategoryId(e.target.value);
                setSpecValues({});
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
          </div>
          <div>
            <label className="field-label">Product name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Gate Valve"
              className="input"
            />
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
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="0.00"
                className="input"
              />
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="input !w-20 text-center uppercase"
              />
            </div>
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

      {/* II. Specifications */}
      <Section
        numeral="II."
        title="Technical specifications"
        description="Fill in specification values for this category, or add a new specification field below."
      >
        <div className="space-y-6">
          {attributes.length === 0 ? (
            <p className="text-sm italic text-muted">
              No specification fields configured yet — add your first field
              below.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {attributes.map((attr) => (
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
              ))}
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
        </div>
      </Section>

      {/* IV. Brand & Suppliers */}
      <Section
        numeral="IV."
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

      <div className="flex justify-end border-t border-line pt-6 sm:pt-8">
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full sm:w-auto !px-8 !py-3"
        >
          {submitting ? "Saving…" : "Save product"}
        </button>
      </div>
    </form>
  );
}
