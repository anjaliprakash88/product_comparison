export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ProductCategory {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
}

export interface Product {
  id: number;
  category: number;
  category_name: string;
  product_name: string;
  product_code: string;
  description: string;
  brand: string;
  is_exclusive: boolean;
  status: "draft" | "active" | "inactive";
}

export interface SpecificationAttribute {
  id: number;
  category: number;
  attribute_name: string;
  data_type: "text" | "number" | "boolean" | "date" | "choice";
  unit: string;
  is_filterable: boolean;
  is_required: boolean;
}

export type StockAvailability =
  | "in_stock"
  | "limited"
  | "out_of_stock"
  | "unknown";

export type SupplierType = "oem" | "distributor";

export type CertificationStatus = "valid" | "expired" | "pending";

export type OfferSortBy =
  | "unit_price"
  | "-unit_price"
  | "delivery_days"
  | "-delivery_days"
  | "id";

export interface OfferFilterRequest {
  category_id?: number | null;
  product_id?: number | null;
  search?: string;
  currency?: string;
  min_price?: string | number | null;
  max_price?: string | number | null;
  max_moq?: number | null;
  max_delivery_days?: number | null;
  stock_availability?: StockAvailability | "";
  supplier_type?: SupplierType | "";
  supplier_ids?: number[];
  country?: string;
  specifications?: Record<string, string[]>;
  accreditation_type_id?: number | null;
  certification_status?: CertificationStatus | null;
  mandatory_only?: boolean;
  sort_by?: OfferSortBy;
}

export interface SupplierOfferItem {
  id: number;
  product_id: number;
  product_name: string;
  supplier_name: string;
  supplier_type: SupplierType;
  model_number: string;
  unit_price: string;
  currency: string;
  unit_of_measure: string;
  minimum_order_quantity: number;
  delivery_days: number | null;
  warranty_period: string;
  stock_availability: StockAvailability;
  valid_until: string | null;
  offer_status: "draft" | "submitted" | "active" | "expired" | "withdrawn";
}

export interface FilteredOffersResponse
  extends PaginatedResponse<SupplierOfferItem> {
  applied_filters: OfferFilterRequest;
}

export interface ComparisonOfferColumn {
  offer_id: number;
  supplier_name: string;
  oem_brand: string;
  model_number: string;
  accreditation: string;
  unit_price: string;
  delivery: string;
  warranty: string;
  availability: string;
}

export interface ComparisonRow {
  criterion: string;
  values: Record<string, string>;
}

export interface ComparisonMatrix {
  offers: ComparisonOfferColumn[];
  rows: ComparisonRow[];
}

export interface SaveComparisonResponse {
  comparison_id: number;
  comparison_name: string;
  status: string;
  matrix: ComparisonMatrix;
}

export interface SavedComparisonRecord {
  comparison_id: number;
  comparison_name: string;
  status: string;
  saved_at: string;
  offer_count: number;
  matrix: ComparisonMatrix;
}

export interface AuthSession {
  authenticated: boolean;
  username: string | null;
}

