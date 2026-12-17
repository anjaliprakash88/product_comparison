export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ProductCategory {
  id: number;
  name: string;
  code: string;
  description: string;
  is_active: boolean;
}

export interface ProductClassification {
  id: number;
  name: string;
  code: string;
  description: string;
  is_active: boolean;
}

export interface Brand {
  id: number;
  name: string;
  country: string;
  description: string;
  is_active: boolean;
}

export type SupplierType = "oem" | "distributor";

export interface PointOfContact {
  id: number;
  supplier: number;
  supplier_name: string;
  name: string;
  email: string;
  phone: string;
  designation: string;
  is_primary: boolean;
}

export interface Supplier {
  id: number;
  supplier_name: string;
  supplier_type: SupplierType;
  country: string;
  contact_details: string;
  status: "active" | "inactive";
  contacts: PointOfContact[];
}

export interface CategoryAttribute {
  id: number;
  category: number;
  name: string;
  attribute_name: string;
  code: string;
  data_type:
    | "text"
    | "number"
    | "decimal"
    | "boolean"
    | "date"
    | "dropdown"
    | "multiselect"
    | "file";
  unit: string;
  options: string[];
  is_required: boolean;
  is_active: boolean;
  display_order: number;
}

export interface ApprovalRequirement {
  id: number;
  category: number;
  category_name: string;
  country: number;
  country_name: string;
  authority: number;
  authority_name: string;
  name: string;
  approval_code: string;
  description: string;
  is_mandatory: boolean;
  is_active: boolean;
}

export interface ProductSpecificationItem {
  attribute: number;
  attribute_name: string;
  attribute_code: string;
  unit: string;
  value_text: string;
  value_json: unknown;
}

export interface ProductCertificateItem {
  id?: number;
  approval_requirement?: number | null;
  certificate_name: string;
  certificate_number: string;
  issued_by?: string;
  issue_date?: string | null;
  expiry_date?: string | null;
}

export interface Product {
  id: number;
  category: number;
  category_name: string;
  category_code: string;
  classification: number | null;
  classification_name: string | null;
  brand: number | null;
  brand_name: string | null;
  manufacturer: number | null;
  manufacturer_name: string | null;
  distributor: number | null;
  distributor_name: string | null;
  point_of_contact: number | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  name: string;
  sku: string;
  country_of_origin: string;
  description: string;
  unit_price: string | null;
  currency: string;
  delivery_days: number | null;
  warranty_period: string;
  is_exclusive: boolean;
  status: "draft" | "active" | "inactive";
  specifications: ProductSpecificationItem[];
  certificates: ProductCertificateItem[];
}

export interface CreateProductPayload {
  category: number;
  classification?: number | null;
  brand?: number | null;
  manufacturer?: number | null;
  distributor?: number | null;
  point_of_contact?: number | null;
  name: string;
  sku: string;
  country_of_origin?: string;
  description?: string;
  unit_price?: string | null;
  currency?: string;
  delivery_days?: number | null;
  warranty_period?: string;
  is_exclusive?: boolean;
  status?: "draft" | "active" | "inactive";
  specifications?: { attribute: number; value_text: string }[];
  certificates?: ProductCertificateItem[];
}

export interface ComparisonProductColumn {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  classification: string;
  brand: string;
  manufacturer: string;
  distributor: string;
  country: string;
  point_of_contact: string;
  certificates: string;
  compliance_status: string;
  unit_price: string;
  delivery: string;
  warranty: string;
}

export interface ComparisonRow {
  criterion: string;
  values: Record<string, string>;
}

export interface ComparisonValidation {
  is_valid: boolean;
  same_category: boolean;
  category_name: string;
  compared_count: number;
  issues: string[];
}

export interface ComparisonMatrix {
  products: ComparisonProductColumn[];
  rows: ComparisonRow[];
  validation: ComparisonValidation;
}

export interface SaveComparisonResponse {
  comparison_id: number;
  title: string;
  created_at: string;
  matrix: ComparisonMatrix;
}

export interface SavedComparisonItem {
  id: number;
  product: number;
  product_name: string;
  product_sku: string;
  position: number;
  snapshot: Record<string, string>;
}

export interface SavedComparisonRecord {
  id: number;
  title: string;
  created_at: string;
  items: SavedComparisonItem[];
}

export interface AuthSession {
  authenticated: boolean;
  username: string | null;
}
