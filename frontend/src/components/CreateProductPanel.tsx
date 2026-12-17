"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus } from "lucide-react";
import {
  ApiError,
  createBrand,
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
    <section className="grid gap-6 border-t border-line py-10 lg:grid-cols-[260px_1fr]">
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
  // Product master
  const [categoryId, setCategoryId] = useState(
    categories[0]?.id ? String(categories[0].id) : ""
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

  // Specifications & certificates
  const [attributes, setAttributes] = useState<CategoryAttribute[]>([]);
  const [specValues, setSpecValues] = useState<Record<number, string>>({});
  const [requirements, setRequirements] = useState<ApprovalRequirement[]>([]);
  const [selectedCerts, setSelectedCerts] = useState<CertState>({});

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

  useEffect(() => {
    if (!categoryId) return;
    let cancelled = false;
    async function loadCategoryConfig() {
      try {
        const [attrs, reqs] = await Promise.all([
          fetchCategoryAttributes(Number(categoryId)),
          fetchApprovalRequirements(Number(categoryId)),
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
  }, [categoryId, onAuthExpired]);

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
    if (!categoryId || !name.trim() || !sku.trim()) return;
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

      const certs = requirements
        .filter((req) => selectedCerts[req.id]?.enabled)
        .map((req) => ({
          approval_requirement: req.id,
          certificate_name: req.approval_code,
          certificate_number:
            selectedCerts[req.id]?.certNumber.trim() ||
            `${req.approval_code.replace(/\s+/g, "")}-${sku.trim()}`,
          issued_by: req.authority_name,
        }));

      const created = await createProduct({
        category: Number(categoryId),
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
        certificates: certs,
      });

      setSuccessMsg(`${created.sku} — ${created.name} has been created.`);
      setName("");
      setSku("");
      setDescription("");
      setSpecValues({});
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
        <button type="submit" disabled={submitting} className="btn-primary self-start lg:self-auto">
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
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="input"
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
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
        description="Specification fields are configured per category."
      >
        {attributes.length === 0 ? (
          <p className="text-sm italic text-muted">
            No specification fields are configured for this category.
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
                    setSpecValues((prev) => ({ ...prev, [attr.id]: e.target.value }))
                  }
                  className="input"
                />
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* III. Certificates */}
      <Section
        numeral="III."
        title="Certificates"
        description="Mandatory certificates for the category are pre-selected."
      >
        {requirements.length === 0 ? (
          <p className="text-sm italic text-muted">
            No certificate requirements for this category.
          </p>
        ) : (
          <div className="divide-y divide-line border-y border-line">
            {requirements.map((req) => {
              const state = selectedCerts[req.id] || { enabled: false, certNumber: "" };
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
                      <span className="ml-2 text-xs text-muted">{req.name}</span>
                    </span>
                    {req.is_mandatory && <span className="tag !text-gold-dark">Mandatory</span>}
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
                      placeholder="Certificate number"
                      className="input font-mono !text-xs sm:!w-56"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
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
            <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className="input">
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
            <select value={contactId} onChange={(e) => setContactId(e.target.value)} className="input">
              <option value="">Select contact</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.supplier_name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPocName}
                onChange={(e) => setNewPocName(e.target.value)}
                placeholder="Name"
                className="input !text-xs"
              />
              <input
                type="email"
                value={newPocEmail}
                onChange={(e) => setNewPocEmail(e.target.value)}
                placeholder="Email"
                className="input !text-xs"
              />
              <input
                type="text"
                value={newPocPhone}
                onChange={(e) => setNewPocPhone(e.target.value)}
                placeholder="Phone"
                className="input !text-xs"
              />
              <button
                type="button"
                onClick={handleQuickAddContact}
                className="btn-outline shrink-0 !px-3"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </Section>

      <div className="flex justify-end border-t border-line pt-8">
        <button type="submit" disabled={submitting} className="btn-primary !px-8 !py-3">
          {submitting ? "Saving…" : "Save product"}
        </button>
      </div>
    </form>
  );
}
