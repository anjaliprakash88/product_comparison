import type {
  ApprovalAuthorityItem,
  ApprovalRequirement,
  AuthSession,
  Brand,
  BuyerPortalAccessRecord,
  CandidateProductItem,
  CandidateSearchResponse,
  CategoryAttribute,
  CategoryRequirementTemplate,
  CheckPortalReplyResponse,
  ComparisonMatrix,
  CountryItem,
  CreatePortalAccessPayload,
  CreateProductPayload,
  CreateTenderPayload,
  CreateTenderRequirementPayload,
  FilteredOffersResponse,
  GoogleOAuthStatus,
  OfferFilterRequest,
  PaginatedResponse,
  PointOfContact,
  Product,
  ProductCategory,
  ProductClassification,
  ProductDocumentItem,
  ProductDocumentType,
  QuickCreateSupplierProductPayload,
  SaveComparisonResponse,
  SavedComparisonRecord,
  SelectionQuantitySummary,
  SendPortalEmailResponse,
  Supplier,
  SupplierType,
  TenderComplianceSheet,
  TenderDocType,
  TenderDocumentItem,
  TenderProductSelectionItem,
  TenderRecord,
  TenderRequirementRecord,
  TenderResponsePackage,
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

export function createCategory(payload: {
  name: string;
  code: string;
  description?: string;
}): Promise<ProductCategory> {
  return requestJson<ProductCategory>("/api/backend/categories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchClassifications(
  pageSize = 100
): Promise<PaginatedResponse<ProductClassification>> {
  return requestJson<PaginatedResponse<ProductClassification>>(
    `/api/backend/classifications?page_size=${pageSize}`
  );
}

export function createClassification(payload: {
  name: string;
  code: string;
  description?: string;
}): Promise<ProductClassification> {
  return requestJson<ProductClassification>("/api/backend/classifications", {
    method: "POST",
    body: JSON.stringify(payload),
  });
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

export function fetchCountries(): Promise<CountryItem[]> {
  return requestJson<CountryItem[]>("/api/backend/accreditations/countries");
}

export function createCountry(payload: {
  name: string;
  code: string;
}): Promise<CountryItem> {
  return requestJson<CountryItem>("/api/backend/accreditations/countries", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchApprovalAuthorities(
  countryId?: number | null
): Promise<ApprovalAuthorityItem[]> {
  const query = countryId ? `?country_id=${countryId}` : "";
  return requestJson<ApprovalAuthorityItem[]>(
    `/api/backend/accreditations/authorities${query}`
  );
}

export function createApprovalAuthority(payload: {
  country: number;
  name: string;
  code: string;
}): Promise<ApprovalAuthorityItem> {
  return requestJson<ApprovalAuthorityItem>(
    "/api/backend/accreditations/authorities",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function createApprovalRequirement(payload: {
  category: number;
  country: number;
  authority: number;
  name: string;
  approval_code: string;
  is_mandatory?: boolean;
}): Promise<ApprovalRequirement> {
  return requestJson<ApprovalRequirement>(
    "/api/backend/accreditations/requirements",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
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

export function fetchProductDetail(productId: number): Promise<Product> {
  return requestJson<Product>(`/api/backend/products/${productId}`);
}

export function createProduct(payload: CreateProductPayload): Promise<Product> {
  return requestJson<Product>("/api/backend/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProduct(
  productId: number,
  payload: Partial<CreateProductPayload>
): Promise<Product> {
  return requestJson<Product>(`/api/backend/products/${productId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteProduct(productId: number): Promise<void> {
  const res = await fetch(`/api/backend/products/${productId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      extractErrorMessage(data, `Failed to delete product (${res.status})`),
      res.status
    );
  }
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

// Supplier Commercial Offers
export function filterSupplierOffers(
  filters: OfferFilterRequest,
  page = 1,
  pageSize = 20
): Promise<FilteredOffersResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return requestJson<FilteredOffersResponse>(
    `/api/backend/offers/filter?${params.toString()}`,
    {
      method: "POST",
      body: JSON.stringify(filters),
    }
  );
}

// Google OAuth 2.0 & Gmail Integration
export function fetchGoogleOAuthStatus(): Promise<GoogleOAuthStatus> {
  return requestJson<GoogleOAuthStatus>("/api/backend/auth/google/status");
}

export function disconnectGoogleOAuth(): Promise<{ connected: boolean }> {
  return requestJson<{ connected: boolean }>(
    "/api/backend/auth/google/disconnect",
    { method: "POST" }
  );
}

// Buyer E-Procurement Portal Access
export function fetchPortalAccessList(options?: {
  country?: string;
  sourcePortal?: string;
  requestStatus?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<BuyerPortalAccessRecord>> {
  const params = new URLSearchParams();
  if (options?.country?.trim()) params.set("country", options.country.trim());
  if (options?.sourcePortal)
    params.set("source_portal", options.sourcePortal);
  if (options?.requestStatus)
    params.set("request_status", options.requestStatus);
  if (options?.search?.trim()) params.set("search", options.search.trim());
  params.set("page", String(options?.page || 1));
  params.set("page_size", String(options?.pageSize || 20));
  return requestJson<PaginatedResponse<BuyerPortalAccessRecord>>(
    `/api/backend/portal-access?${params.toString()}`
  );
}

export function createPortalAccess(
  payload: CreatePortalAccessPayload
): Promise<BuyerPortalAccessRecord> {
  return requestJson<BuyerPortalAccessRecord>("/api/backend/portal-access", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePortalAccess(
  id: number,
  payload: Partial<CreatePortalAccessPayload>
): Promise<BuyerPortalAccessRecord> {
  return requestJson<BuyerPortalAccessRecord>(
    `/api/backend/portal-access/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deletePortalAccess(id: number): Promise<void> {
  const res = await fetch(`/api/backend/portal-access/${id}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    throw new ApiError(
      `Failed to delete portal access record (${res.status})`,
      res.status
    );
  }
}

export function sendPortalAccessEmail(
  id: number
): Promise<SendPortalEmailResponse> {
  return requestJson<SendPortalEmailResponse>(
    `/api/backend/portal-access/${id}/send-email`,
    { method: "POST" }
  );
}

export function checkPortalAccessReply(
  id: number
): Promise<CheckPortalReplyResponse> {
  return requestJson<CheckPortalReplyResponse>(
    `/api/backend/portal-access/${id}/check-reply`,
    { method: "POST" }
  );
}

// Comparisons
export function compareProducts(
  productIds?: number[],
  requirementId?: number | null
): Promise<ComparisonMatrix> {
  const payload: { product_ids?: number[]; requirement_id?: number } = {};
  if (productIds && productIds.length >= 1) {
    payload.product_ids = productIds;
  }
  if (requirementId) {
    payload.requirement_id = requirementId;
  }
  return requestJson<ComparisonMatrix>("/api/backend/comparisons/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveComparison(payload: {
  title: string;
  product_ids?: number[];
  requirement_id?: number | null;
}): Promise<SaveComparisonResponse> {
  const body: {
    title: string;
    product_ids?: number[];
    requirement_id?: number;
  } = { title: payload.title };
  if (payload.product_ids && payload.product_ids.length >= 1) {
    body.product_ids = payload.product_ids;
  }
  if (payload.requirement_id) {
    body.requirement_id = payload.requirement_id;
  }
  return requestJson<SaveComparisonResponse>("/api/backend/comparisons/save", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchSavedComparisons(): Promise<SavedComparisonRecord[]> {
  return requestJson<SavedComparisonRecord[]>("/api/backend/comparisons");
}

// Tenders & Unified Procurement Workflow
export function fetchTenders(options?: {
  status?: string;
  tenderType?: string;
  buyerPortalId?: number | null;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<TenderRecord>> {
  const params = new URLSearchParams();
  if (options?.status) params.set("status", options.status);
  if (options?.tenderType) params.set("tender_type", options.tenderType);
  if (options?.buyerPortalId)
    params.set("buyer_portal", String(options.buyerPortalId));
  if (options?.search?.trim()) params.set("search", options.search.trim());
  params.set("page", String(options?.page || 1));
  params.set("page_size", String(options?.pageSize || 20));
  return requestJson<PaginatedResponse<TenderRecord>>(
    `/api/backend/tenders?${params.toString()}`
  );
}

export function fetchTenderDetail(tenderId: number): Promise<TenderRecord> {
  return requestJson<TenderRecord>(`/api/backend/tenders/${tenderId}`);
}

export function createTender(
  payload: CreateTenderPayload
): Promise<TenderRecord> {
  return requestJson<TenderRecord>("/api/backend/tenders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTender(
  tenderId: number,
  payload: Partial<CreateTenderPayload>
): Promise<TenderRecord> {
  return requestJson<TenderRecord>(`/api/backend/tenders/${tenderId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteTender(tenderId: number): Promise<void> {
  const res = await fetch(`/api/backend/tenders/${tenderId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    throw new ApiError(`Failed to delete tender (${res.status})`, res.status);
  }
}

export async function uploadTenderDocuments(payload: {
  tenderId: number;
  docType: TenderDocType;
  title?: string;
  files: File[];
}): Promise<TenderDocumentItem[]> {
  const formData = new FormData();
  formData.append("doc_type", payload.docType);
  if (payload.title?.trim()) {
    formData.append("title", payload.title.trim());
  }
  for (const file of payload.files) {
    formData.append("files", file);
  }

  const res = await fetch(
    `/api/backend/tenders/${payload.tenderId}/documents`,
    {
      method: "POST",
      body: formData,
    }
  );

  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      extractErrorMessage(data, `Tender document upload failed (${res.status})`),
      res.status
    );
  }

  return (await res.json()) as TenderDocumentItem[];
}

export function deleteTenderDocument(
  tenderId: number,
  docId: number
): Promise<{ deleted: boolean }> {
  return requestJson<{ deleted: boolean }>(
    `/api/backend/tenders/${tenderId}/documents/${docId}`,
    { method: "DELETE" }
  );
}

export function getTenderDocumentDownloadUrl(
  tenderId: number,
  docId: number
): string {
  return `/api/backend/tenders/${tenderId}/documents/${docId}/download`;
}

export function fetchCategoryRequirementTemplate(
  categoryId: number,
  countryId?: number | null
): Promise<CategoryRequirementTemplate> {
  const query = countryId ? `?country_id=${countryId}` : "";
  return requestJson<CategoryRequirementTemplate>(
    `/api/backend/categories/${categoryId}/requirement-template${query}`
  );
}

export function createTenderRequirement(
  tenderId: number,
  payload: CreateTenderRequirementPayload
): Promise<TenderRequirementRecord> {
  return requestJson<TenderRequirementRecord>(
    `/api/backend/tenders/${tenderId}/requirements`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function updateTenderRequirement(
  requirementId: number,
  payload: Partial<CreateTenderRequirementPayload>
): Promise<TenderRequirementRecord> {
  return requestJson<TenderRequirementRecord>(
    `/api/backend/requirements/${requirementId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteTenderRequirement(
  requirementId: number
): Promise<void> {
  const res = await fetch(`/api/backend/requirements/${requirementId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    throw new ApiError(
      `Failed to delete BOQ requirement (${res.status})`,
      res.status
    );
  }
}

export function searchRequirementCandidates(
  requirementId: number,
  options?: {
    search?: string;
    categoryId?: number | null;
    classificationId?: number | null;
  }
): Promise<CandidateSearchResponse> {
  const params = new URLSearchParams();
  if (options?.search?.trim()) params.set("search", options.search.trim());
  if (options?.categoryId)
    params.set("category_id", String(options.categoryId));
  if (options?.classificationId)
    params.set("classification_id", String(options.classificationId));
  const query = params.toString() ? `?${params.toString()}` : "";
  return requestJson<CandidateSearchResponse>(
    `/api/backend/requirements/${requirementId}/candidate-products${query}`
  );
}

export function addRequirementCandidate(
  requirementId: number,
  payload: { product: number; notes?: string }
): Promise<CandidateProductItem> {
  return requestJson<CandidateProductItem>(
    `/api/backend/requirements/${requirementId}/candidates`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function bulkAddRequirementCandidates(
  requirementId: number,
  payload: { product_ids: number[]; notes?: string }
): Promise<CandidateProductItem[]> {
  return requestJson<CandidateProductItem[]>(
    `/api/backend/requirements/${requirementId}/candidates/bulk`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function removeRequirementCandidate(
  requirementId: number,
  productId: number
): Promise<void> {
  const res = await fetch(
    `/api/backend/requirements/${requirementId}/candidates/${productId}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      extractErrorMessage(data, `Failed to remove candidate (${res.status})`),
      res.status
    );
  }
}

export function quickCreateSupplierProductForRequirement(
  requirementId: number,
  payload: QuickCreateSupplierProductPayload
): Promise<{
  product_id: number;
  product_name: string;
  product_sku: string;
  candidate: CandidateProductItem;
}> {
  return requestJson<{
    product_id: number;
    product_name: string;
    product_sku: string;
    candidate: CandidateProductItem;
  }>(`/api/backend/requirements/${requirementId}/supplier-products`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createRequirementSelection(
  requirementId: number,
  payload: {
    product: number;
    supplier_offer?: number | null;
    selected_quantity: string;
    compliance_notes?: string;
  }
): Promise<{
  selection: TenderProductSelectionItem;
  summary: SelectionQuantitySummary;
}> {
  return requestJson<{
    selection: TenderProductSelectionItem;
    summary: SelectionQuantitySummary;
  }>(`/api/backend/requirements/${requirementId}/selections`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateRequirementSelection(
  selectionId: number,
  payload: {
    selected_quantity?: string;
    compliance_notes?: string;
  }
): Promise<{
  selection: TenderProductSelectionItem;
  summary: SelectionQuantitySummary;
}> {
  return requestJson<{
    selection: TenderProductSelectionItem;
    summary: SelectionQuantitySummary;
  }>(`/api/backend/selections/${selectionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteRequirementSelection(selectionId: number): Promise<{
  deleted: boolean;
  summary: SelectionQuantitySummary;
}> {
  return requestJson<{
    deleted: boolean;
    summary: SelectionQuantitySummary;
  }>(`/api/backend/selections/${selectionId}`, {
    method: "DELETE",
  });
}

export function fetchTenderComplianceSheet(
  tenderId: number
): Promise<TenderComplianceSheet> {
  return requestJson<TenderComplianceSheet>(
    `/api/backend/tenders/${tenderId}/compliance-sheet`
  );
}

export function fetchTenderResponsePackage(
  tenderId: number
): Promise<TenderResponsePackage> {
  return requestJson<TenderResponsePackage>(
    `/api/backend/tenders/${tenderId}/response-package`
  );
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
