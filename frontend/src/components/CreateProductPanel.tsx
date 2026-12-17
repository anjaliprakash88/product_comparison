"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Sliders,
  UserPlus,
} from "lucide-react";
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
  // Core product fields (Steps 1–3)
  const [categoryId, setCategoryId] = useState<string>(
    categories[0]?.id ? String(categories[0].id) : ""
  );
  const [classificationId, setClassificationId] = useState<string>(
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

  // Step 4: Dynamic specs
  const [attributes, setAttributes] = useState<CategoryAttribute[]>([]);
  const [specValues, setSpecValues] = useState<Record<number, string>>({});

  // Step 5: Required certificates
  const [requirements, setRequirements] = useState<ApprovalRequirement[]>([]);
  const [selectedCerts, setSelectedCerts] = useState<
    Record<number, { enabled: boolean; certNumber: string }>
  >({});

  // Steps 6–7: Brand, Manufacturer, Distributor, Point of Contact
  const [brandId, setBrandId] = useState<string>("");
  const [manufacturerId, setManufacturerId] = useState<string>("");
  const [distributorId, setDistributorId] = useState<string>("");
  const [contactId, setContactId] = useState<string>("");

  // Quick-add inline mini forms
  const [newBrandName, setNewBrandName] = useState("");
  const [newMfgName, setNewMfgName] = useState("");
  const [newDistName, setNewDistName] = useState("");
  const [newPocName, setNewPocName] = useState("");
  const [newPocEmail, setNewPocEmail] = useState("");
  const [newPocPhone, setNewPocPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Load dynamic attributes & certificate requirements when category changes
  useEffect(() => {
    if (!categoryId) return;
    let cancelled = false;
    async function loadCategoryConfig() {
      try {
        const [attrs, reqs] = await Promise.all([
          fetchCategoryAttributes(Number(categoryId)),
          fetchApprovalRequirements(Number(categoryId)),
        ]);
        if (!cancelled) {
          setAttributes(attrs);
          setRequirements(reqs);
          const initialCerts: Record<
            number,
            { enabled: boolean; certNumber: string }
          > = {};
          for (const r of reqs) {
            initialCerts[r.id] = {
              enabled: r.is_mandatory,
              certNumber: "",
            };
          }
          setSelectedCerts(initialCerts);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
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
      const created = await createBrand({
        name: newBrandName.trim(),
        country,
      });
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
      setError(
        "Select a Distributor or Manufacturer first before adding a Point of Contact."
      );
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
        unit_price: unitPrice.trim() ? unitPrice.trim() : null,
        currency: currency.trim() || "USD",
        delivery_days: deliveryDays.trim() ? Number(deliveryDays) : null,
        warranty_period: warrantyPeriod.trim(),
        specifications: specs,
        certificates: certs,
      });

      setSuccessMsg(
        `Product ${created.sku} (${created.name}) created! You can add more products or compare them now.`
      );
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
      setError(
        err instanceof Error ? err.message : "Failed to create product."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Create Product Workflow
          </h2>
          <p className="text-xs text-slate-500">
            Category → Classification → Product Master → Specifications →
            Certificates → Brand & Manufacturer → Distributor & Point of Contact
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Steps 1–3: Category, Classification & Product Master */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          1. Category, Classification & Product Master
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Product Category *
            </label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Product Classification
            </label>
            <select
              value={classificationId}
              onChange={(e) => setClassificationId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select Grouping</option>
              {classifications.map((cl) => (
                <option key={cl.id} value={cl.id}>
                  {cl.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='e.g. Gate Valve 4" Class 300'
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Product Code / SKU *
            </label>
            <input
              type="text"
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="e.g. GV-011"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Country of Origin
            </label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="e.g. Germany"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Unit Price ({currency})
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="1250.00"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="w-16 rounded-xl border border-slate-200 bg-slate-50/50 px-2 py-2 text-xs uppercase text-center"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Delivery (Days)
            </label>
            <input
              type="number"
              min={0}
              value={deliveryDays}
              onChange={(e) => setDeliveryDays(e.target.value)}
              placeholder="14"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Warranty Period
            </label>
            <input
              type="text"
              value={warrantyPeriod}
              onChange={(e) => setWarrantyPeriod(e.target.value)}
              placeholder="24 months"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Step 4: Technical Specifications */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            2. Configure Technical Specifications
          </h3>
        </div>
        {attributes.length === 0 ? (
          <p className="text-xs text-slate-400">
            No configured specification attributes for this category yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {attributes.map((attr) => (
              <div key={attr.id}>
                <label className="block text-xs font-medium text-slate-600 mb-1">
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Step 5: Required Certificates */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            3. Assign Required Certificates
          </h3>
        </div>
        {requirements.length === 0 ? (
          <p className="text-xs text-slate-400">
            No certificate requirements configured for this category.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {requirements.map((req) => {
              const state = selectedCerts[req.id] || {
                enabled: false,
                certNumber: "",
              };
              return (
                <div
                  key={req.id}
                  className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={state.enabled}
                        onChange={(e) =>
                          setSelectedCerts((prev) => ({
                            ...prev,
                            [req.id]: { ...state, enabled: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      {req.approval_code} — {req.name}
                    </span>
                    {req.is_mandatory && (
                      <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                        Mandatory
                      </span>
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
                      placeholder="Certificate number (auto-generated if blank)"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Steps 6–7: Brand, Manufacturer, Distributor & Point of Contact */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
        <h3 className="text-sm font-semibold text-slate-900">
          4. Brand, Manufacturer, Distributor & Point of Contact
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Brand */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
              Brand
            </label>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select Brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                placeholder="Quick add brand..."
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleQuickAddBrand}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
          </div>

          {/* Manufacturer */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
              Manufacturer (OEM)
            </label>
            <select
              value={manufacturerId}
              onChange={(e) => setManufacturerId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select Manufacturer</option>
              {manufacturers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.supplier_name} ({m.country || "—"})
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newMfgName}
                onChange={(e) => setNewMfgName(e.target.value)}
                placeholder="Quick add manufacturer..."
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => handleQuickAddSupplier("oem")}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
          </div>

          {/* Distributor */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
              Distributor
            </label>
            <select
              value={distributorId}
              onChange={(e) => setDistributorId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select Distributor</option>
              {distributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.supplier_name} ({d.country || "—"})
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newDistName}
                onChange={(e) => setNewDistName(e.target.value)}
                placeholder="Quick add distributor..."
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => handleQuickAddSupplier("distributor")}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
          </div>
        </div>

        {/* Point of Contact */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <UserPlus className="h-3.5 w-3.5 text-indigo-600" />
            Point of Contact
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <select
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select Existing Contact</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.supplier_name} ({c.email || c.phone || "—"})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                value={newPocName}
                onChange={(e) => setNewPocName(e.target.value)}
                placeholder="Name (John)"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
              />
              <input
                type="email"
                value={newPocEmail}
                onChange={(e) => setNewPocEmail(e.target.value)}
                placeholder="Email"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newPocPhone}
                  onChange={(e) => setNewPocPhone(e.target.value)}
                  placeholder="Phone"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleQuickAddContact}
                  className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 cursor-pointer shrink-0"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50 cursor-pointer transition"
        >
          <Plus className="h-4 w-4" />
          {submitting ? "Creating Product..." : "Create Product"}
        </button>
      </div>
    </form>
  );
}

