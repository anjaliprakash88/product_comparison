import type {
  ApprovalRequirement,
  AuthSession,
  Brand,
  CategoryAttribute,
  ComparisonMatrix,
  CreateProductPayload,
  PaginatedResponse,
  PointOfContact,
  Product,
  ProductCategory,
  ProductClassification,
  ProductDocumentItem,
  ProductDocumentType,
  SaveComparisonResponse,
  SavedComparisonRecord,
  Supplier,
  SupplierType,
} from "@/types/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const obj = data as Record<string, unknown>;
  if (typeof obj.detail === "string") return obj.detail;
  if (Array.isArray(obj.detail)) {
    return obj.detail.map(String).join(" ");
  }
  const firstEntry = Object.entries(obj)[0];
  if (firstEntry) {
    const [key, value] = firstEntry;
    if (Array.isArray(value)) {
      return `${key}: ${value.map(String).join(", ")}`;
    }
    if (typeof value === "string") {
      return `${key}: ${value}`;
    }
  }
  return fallback;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // non-JSON response
    }
    throw new ApiError(
      extractErrorMessage(data, `Request failed with status ${res.status}`),
      res.status
    );
  }

  return (await res.json()) as T;
}

// Auth
export function fetchSession(): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/session");
}

export function login(username: string, password: string): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function logout(): Promise<{ authenticated: boolean }> {
  return requestJson<{ authenticated: boolean }>("/api/auth/logout", {
    method: "POST",
  });
}

// Master Data: Categories, Classifications, Brands
export function fetchCategories(
  pageSize = 100
): Promise<PaginatedResponse<ProductCategory>> {
  return requestJson<PaginatedResponse<ProductCategory>>(
    `/api/backend/categories?page_size=${pageSize}`
  );
}

export function fetchClassifications(
  pageSize = 100
): Promise<PaginatedResponse<ProductClassification>> {
  return requestJson<PaginatedResponse<ProductClassification>>(
    `/api/backend/classifications?page_size=${pageSize}`
  );
}

export function fetchBrands(
  pageSize = 100
): Promise<PaginatedResponse<Brand>> {
  return requestJson<PaginatedResponse<Brand>>(
    `/api/backend/brands?page_size=${pageSize}`
  );
}

export function createBrand(payload: {
  name: string;
  country?: string;
}): Promise<Brand> {
  return requestJson<Brand>("/api/backend/brands", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Suppliers (Manufacturers & Distributors) + Point of Contact
export function fetchSuppliers(
  supplierType?: SupplierType
): Promise<PaginatedResponse<Supplier>> {
  const params = new URLSearchParams({ page_size: "100" });
  if (supplierType) params.set("supplier_type", supplierType);
  return requestJson<PaginatedResponse<Supplier>>(
    `/api/backend/suppliers?${params.toString()}`
  );
}

export function createSupplier(payload: {
  supplier_name: string;
  supplier_type: SupplierType;
  country?: string;
}): Promise<Supplier> {
  return requestJson<Supplier>("/api/backend/suppliers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchContacts(
  supplierId?: number | null
): Promise<PaginatedResponse<PointOfContact>> {
  const params = new URLSearchParams({ page_size: "100" });
  if (supplierId) params.set("supplier_id", String(supplierId));
  return requestJson<PaginatedResponse<PointOfContact>>(
    `/api/backend/contacts?${params.toString()}`
  );
}

export function createContact(payload: {
  supplier: number;
  name: string;
  email?: string;
  phone?: string;
  designation?: string;
}): Promise<PointOfContact> {
  return requestJson<PointOfContact>("/api/backend/contacts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Category Technical Attributes & Certificate Requirements
export function fetchCategoryAttributes(
  categoryId: number
): Promise<CategoryAttribute[]> {
  return requestJson<CategoryAttribute[]>(
    `/api/backend/categories/${categoryId}/filter-attributes`
  );
}

export function createCategoryAttribute(
  categoryId: number,
  payload: {
    name: string;
    code: string;
    unit?: string;
    is_required?: boolean;
  }
): Promise<CategoryAttribute> {
  return requestJson<CategoryAttribute>(
    `/api/backend/categories/${categoryId}/filter-attributes`,
    {
      method: "POST",
      body: JSON.stringify({
        category: categoryId,
        name: payload.name,
        code: payload.code,
        unit: payload.unit || "",
        data_type: "text",
        is_required: Boolean(payload.is_required),
        is_active: true,
      }),
    }
  );
}

export function fetchApprovalRequirements(
  categoryId?: number | null
): Promise<ApprovalRequirement[]> {
  const params = new URLSearchParams();
  if (categoryId) params.set("category_id", String(categoryId));
  const query = params.toString() ? `?${params.toString()}` : "";
  return requestJson<ApprovalRequirement[]>(
    `/api/backend/accreditations/requirements${query}`
  );
}

// Products
export function fetchProducts(options: {
  categoryId?: number | null;
  classificationId?: number | null;
  brandId?: number | null;
  country?: string;
  search?: string;
  minPrice?: string;
  maxPrice?: string;
  priceCurrency?: "USD" | "AED";
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<Product>> {
  const params = new URLSearchParams();
  if (options.categoryId) params.set("category_id", String(options.categoryId));
  if (options.classificationId)
    params.set("classification_id", String(options.classificationId));
  if (options.brandId) params.set("brand_id", String(options.brandId));
  if (options.country?.trim()) params.set("country", options.country.trim());
  if (options.search?.trim()) params.set("search", options.search.trim());
  if (options.minPrice?.trim()) params.set("min_price", options.minPrice.trim());
  if (options.maxPrice?.trim()) params.set("max_price", options.maxPrice.trim());
  if (options.priceCurrency) params.set("price_currency", options.priceCurrency);
  params.set("page", String(options.page || 1));
  params.set("page_size", String(options.pageSize || 20));
  return requestJson<PaginatedResponse<Product>>(
    `/api/backend/products?${params.toString()}`
  );
}

export function createProduct(payload: CreateProductPayload): Promise<Product> {
  return requestJson<Product>("/api/backend/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Product General Documents (Multipart Upload, Delete, Download URL)
export async function uploadProductDocument(payload: {
  productId: number;
  title: string;
  documentType: ProductDocumentType;
  file: File;
}): Promise<ProductDocumentItem> {
  const formData = new FormData();
  formData.append("product", String(payload.productId));
  formData.append("title", payload.title);
  formData.append("document_type", payload.documentType);
  formData.append("file", payload.file);

  const res = await fetch("/api/backend/products/documents", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      extractErrorMessage(data, `Document upload failed (${res.status})`),
      res.status
    );
  }

  return (await res.json()) as ProductDocumentItem;
}

export async function deleteProductDocument(docId: number): Promise<void> {
  const res = await fetch(`/api/backend/products/documents/${docId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    throw new ApiError(`Failed to delete document (${res.status})`, res.status);
  }
}

export function getProductDocumentDownloadUrl(docId: number): string {
  return `/api/backend/products/documents/${docId}/download`;
}

// Comparisons
export function compareProducts(productIds: number[]): Promise<ComparisonMatrix> {
  return requestJson<ComparisonMatrix>("/api/backend/comparisons/compare", {
    method: "POST",
    body: JSON.stringify({ product_ids: productIds }),
  });
}

export function saveComparison(payload: {
  title: string;
  product_ids: number[];
}): Promise<SaveComparisonResponse> {
  return requestJson<SaveComparisonResponse>("/api/backend/comparisons/save", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchSavedComparisons(): Promise<SavedComparisonRecord[]> {
  return requestJson<SavedComparisonRecord[]>("/api/backend/comparisons");
}

// Exports
export async function downloadComparisonReport(
  comparisonId: number,
  format: "excel" | "pdf"
): Promise<void> {
  const url = `/api/backend/comparisons/${comparisonId}/export/${format}`;
  const res = await fetch(url, { method: "GET" });

  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      extractErrorMessage(data, `Export failed (${res.status})`),
      res.status
    );
  }

  const blob = await res.blob();
  const ext = format === "excel" ? "xlsx" : "pdf";
  const downloadUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `comparison_${comparisonId}.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(downloadUrl);
}
