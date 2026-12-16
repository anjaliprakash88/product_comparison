import type {
  AuthSession,
  ComparisonMatrix,
  FilteredOffersResponse,
  OfferFilterRequest,
  PaginatedResponse,
  Product,
  ProductCategory,
  SaveComparisonResponse,
  SpecificationAttribute,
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

// Categories & Products
export function fetchCategories(
  page = 1,
  pageSize = 100
): Promise<PaginatedResponse<ProductCategory>> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return requestJson<PaginatedResponse<ProductCategory>>(
    `/api/backend/categories?${params.toString()}`
  );
}

export function fetchProducts(options: {
  categoryId?: number | null;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<Product>> {
  const params = new URLSearchParams();
  if (options.categoryId) params.set("category_id", String(options.categoryId));
  if (options.search?.trim()) params.set("search", options.search.trim());
  params.set("page", String(options.page || 1));
  params.set("page_size", String(options.pageSize || 20));
  return requestJson<PaginatedResponse<Product>>(
    `/api/backend/products?${params.toString()}`
  );
}

export function fetchCategoryFilterAttributes(
  categoryId: number
): Promise<SpecificationAttribute[]> {
  return requestJson<SpecificationAttribute[]>(
    `/api/backend/categories/${categoryId}/filter-attributes`
  );
}

// Offers
export function filterOffers(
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

// Comparisons
export function compareOffers(offerIds: number[]): Promise<ComparisonMatrix> {
  return requestJson<ComparisonMatrix>("/api/backend/comparisons/compare", {
    method: "POST",
    body: JSON.stringify({ offer_ids: offerIds }),
  });
}

export function saveComparison(payload: {
  comparison_name: string;
  product_id?: number | null;
  offer_ids: number[];
}): Promise<SaveComparisonResponse> {
  return requestJson<SaveComparisonResponse>("/api/backend/comparisons/save", {
    method: "POST",
    body: JSON.stringify(payload),
  });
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

