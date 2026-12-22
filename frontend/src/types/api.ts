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

export interface CountryItem {
  id: number;
  name: string;
  code: string;
}

export interface ApprovalAuthorityItem {
  id: number;
  country: number;
  country_name: string;
  name: string;
  code: string;
  description: string;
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

export type ProductDocumentType =
  | "datasheet"
  | "drawing"
  | "brochure"
  | "manual"
  | "sds"
  | "other";

export const DOCUMENT_TYPE_OPTIONS: {
  value: ProductDocumentType;
  label: string;
}[] = [
  { value: "datasheet", label: "Technical Datasheet" },
  { value: "drawing", label: "Technical Drawing" },
  { value: "brochure", label: "Catalog / Brochure" },
  { value: "manual", label: "User / Installation Manual" },
  { value: "sds", label: "Safety Data Sheet (SDS)" },
  { value: "other", label: "Other Document" },
];

export interface ProductDocumentItem {
  id: number;
  product: number;
  title: string;
  document_type: ProductDocumentType;
  document_type_display: string;
  file: string;
  filename: string;
  uploaded_at: string;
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
  unit_price_usd?: string | null;
  unit_price_aed?: string | null;
  unit_price_display?: string;
  usd_to_aed_rate?: string;
  delivery_days: number | null;
  warranty_period: string;
  is_exclusive: boolean;
  status: "draft" | "active" | "inactive";
  specifications: ProductSpecificationItem[];
  certificates: ProductCertificateItem[];
  documents: ProductDocumentItem[];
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
  specifications?: {
    attribute: number;
    value_text: string;
    value_json?: unknown;
  }[];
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
  documents?: string;
  document_items?: {
    id: number;
    title: string;
    document_type: ProductDocumentType;
    document_type_display: string;
  }[];
  compliance_status: string;
  technical_match_percent?: number | null;
  mandatory_issues?: string[];
  has_mandatory_mismatch?: boolean;
  unit_price: string;
  unit_price_usd?: string | null;
  unit_price_aed?: string | null;
  delivery: string;
  warranty: string;
}

export interface ComparisonPriceSummary {
  min: string | null;
  max: string | null;
  currency: string;
  display: string;
  min_usd: string | null;
  max_usd: string | null;
  spread_usd: string | null;
  min_aed: string | null;
  max_aed: string | null;
  spread_aed: string | null;
  usd_to_aed_rate: string;
}

export type ComparisonCellStatus =
  | "match"
  | "partial_match"
  | "mismatch"
  | "not_provided"
  | "not_applicable";

export interface ComparisonRow {
  criterion: string;
  required?: string;
  values: Record<string, string>;
  statuses?: Record<string, ComparisonCellStatus>;
}

export interface ComparisonValidation {
  is_valid: boolean;
  same_category: boolean;
  category_name: string;
  compared_count: number;
  issues: string[];
}

export interface RequirementBaselineSpec {
  attribute_id: number;
  attribute: string;
  unit: string;
  value_text: string;
  value_json: unknown;
  display_value: string;
  is_mandatory: boolean;
}

export interface RequirementBaselineCert {
  id: number;
  approval_requirement_id: number | null;
  certificate_name: string;
  is_mandatory: boolean;
}

export interface RequirementBaseline {
  id: number;
  tender_id: number;
  tender_number: string;
  boq_number: string;
  required_product_name: string;
  category: string;
  classification: string | null;
  quantity: string;
  uom: string;
  buyer_target_price: string | null;
  currency: string;
  delivery_period: string;
  warranty: string;
  delivery_address: string;
  standards_notes: string;
  specifications: RequirementBaselineSpec[];
  certificates: RequirementBaselineCert[];
  criterion_values?: Record<string, string>;
}

export interface ComparisonMatrix {
  products: ComparisonProductColumn[];
  rows: ComparisonRow[];
  validation: ComparisonValidation;
  price_summary?: ComparisonPriceSummary;
  requirement_baseline?: RequirementBaseline;
}

export interface SaveComparisonResponse {
  comparison_id: number;
  title: string;
  requirement_id?: number | null;
  created_at: string;
  matrix: ComparisonMatrix;
  requirement_baseline?: RequirementBaseline;
}

export interface SavedComparisonItem {
  id: number;
  product: number;
  product_name: string;
  product_sku: string;
  product_code?: string;
  position: number;
  snapshot: Record<string, string>;
}

export interface SavedComparisonRecord {
  id: number;
  title: string;
  requirement?: number | null;
  requirement_baseline?: Partial<RequirementBaseline>;
  created_at: string;
  items: SavedComparisonItem[];
}

export interface AuthSession {
  authenticated: boolean;
  username: string | null;
}

// =======================================================================
// Google OAuth 2.0 & Gmail Integration Types
// =======================================================================
export interface GoogleOAuthStatus {
  configured: boolean;
  connected: boolean;
  google_email: string | null;
  has_send_scope: boolean;
  has_read_scope: boolean;
  redirect_uri: string;
  connect_url: string;
}

// =======================================================================
// Buyer E-Procurement Portal Access Types
// =======================================================================
export type PortalEmirate =
  | "ABU_DHABI"
  | "DUBAI"
  | "SHARJAH"
  | "AJMAN"
  | "UMM_AL_QUWAIN"
  | "RAS_AL_KHAIMAH"
  | "FUJAIRAH";

export const UAE_EMIRATES: { value: PortalEmirate; label: string }[] = [
  { value: "DUBAI", label: "Dubai" },
  { value: "ABU_DHABI", label: "Abu Dhabi" },
  { value: "SHARJAH", label: "Sharjah" },
  { value: "AJMAN", label: "Ajman" },
  { value: "RAS_AL_KHAIMAH", label: "Ras Al Khaimah" },
  { value: "FUJAIRAH", label: "Fujairah" },
  { value: "UMM_AL_QUWAIN", label: "Umm Al Quwain" },
];

export type PortalSourceType =
  | "ORACLE"
  | "SAP_ARIBA"
  | "TEJARI"
  | "DIRECT_PORTAL";

export const PORTAL_SOURCES: { value: PortalSourceType; label: string }[] = [
  { value: "SAP_ARIBA", label: "SAP Ariba" },
  { value: "ORACLE", label: "Oracle E-Procurement" },
  { value: "TEJARI", label: "Tejari / UAE Portal" },
  { value: "DIRECT_PORTAL", label: "Direct Authority Portal" },
];

export type PortalRequestStatus =
  | "REQUEST_SENT"
  | "DOCS_VERIFICATION"
  | "APPROVED"
  | "REJECTED";

export const PORTAL_REQUEST_STATUSES: {
  value: PortalRequestStatus;
  label: string;
}[] = [
  { value: "REQUEST_SENT", label: "Request Sent (Interest Email)" },
  { value: "DOCS_VERIFICATION", label: "Docs Under Verification" },
  { value: "APPROVED", label: "Approved (Access Active)" },
  { value: "REJECTED", label: "Rejected" },
];

export type PortalAccessMode = "EMAIL_REQUEST" | "DIRECT_ACCESS";

export const RECEIVED_VIA_OPTIONS: string[] = [
  "Email",
  "Phone",
  "Direct Portal",
  "External Source",
];

export const SUBMITTED_DOCUMENT_OPTIONS: string[] = [
  "Trade License",
  "TRN Certificate",
  "ISO 9001",
  "Company Profile",
];

export interface BuyerPortalAccessRecord {
  id: number;
  country: string;
  state: string;
  state_display: string;
  location_display: string;
  emirate: PortalEmirate | "";
  emirate_display: string;
  buyer_company: string;
  source_portal: PortalSourceType;
  source_portal_display: string;
  buyer_email: string;
  submitted_documents: string;
  request_status: PortalRequestStatus;
  request_status_display: string;
  portal_url: string;
  portal_username: string;
  portal_credentials_notes: string;
  received_via?: string;
  gmail_message_id: string;
  gmail_thread_id: string;
  email_sent_from: string;
  email_sent_at: string | null;
  reply_received: boolean;
  reply_message_id: string;
  reply_from: string;
  reply_subject: string;
  reply_snippet: string;
  reply_body: string;
  reply_received_at: string | null;
  last_reply_checked_at: string | null;
  tenders_count?: number;
  requested_at: string;
  approved_at: string | null;
  updated_at: string;
  email_sent?: boolean;
  email_error?: string;
}

export interface CreatePortalAccessPayload {
  mode?: PortalAccessMode;
  country: string;
  state?: string;
  emirate?: PortalEmirate | "";
  buyer_company: string;
  source_portal: PortalSourceType;
  buyer_email: string;
  submitted_documents?: string | string[];
  request_status?: PortalRequestStatus;
  portal_url?: string;
  portal_username?: string;
  portal_credentials_notes?: string;
  received_via?: string;
  send_email?: boolean;
}

export interface SendPortalEmailResponse {
  email_sent: boolean;
  email_from: string;
  email_to: string;
  email_message_id: string;
  email_thread_id: string;
  portal: BuyerPortalAccessRecord;
  message: string;
}

export interface CheckPortalReplyResponse {
  reply_found: boolean;
  portal: BuyerPortalAccessRecord;
}

// =======================================================================
// Supplier Commercial Offers Types
// =======================================================================
export type StockAvailability =
  | "in_stock"
  | "limited"
  | "out_of_stock"
  | "unknown";

export type OfferSortBy =
  | "unit_price"
  | "-unit_price"
  | "delivery_days"
  | "-delivery_days"
  | "id";

export interface OfferFilterRequest {
  category_id?: number | null;
  classification_id?: number | null;
  brand_id?: number | null;
  product_id?: number | null;
  search?: string;
  currency?: string;
  min_price?: string | null;
  max_price?: string | null;
  max_moq?: number | null;
  max_delivery_days?: number | null;
  stock_availability?: StockAvailability | "";
  supplier_type?: SupplierType | "";
  country?: string;
  certification_status?: "valid" | "expired" | null;
  mandatory_only?: boolean;
  sort_by?: OfferSortBy;
}

export interface SupplierOfferItem {
  id: number;
  product_id: number;
  product_name: string;
  product_sku: string;
  classification_name: string | null;
  brand_name: string | null;
  manufacturer_name: string | null;
  country: string;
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
  offer_status: string;
  certificates_summary: string;
}

export interface FilteredOffersResponse
  extends PaginatedResponse<SupplierOfferItem> {
  applied_filters: OfferFilterRequest;
}

// =======================================================================
// Tenders & BOQ Sourcing Types
// =======================================================================
export type TenderType =
  | "RFQ"
  | "RFP"
  | "RFI"
  | "ITT"
  | "RFT"
  | "EOI"
  | "OTHER";

export const TENDER_TYPES: { value: TenderType; label: string }[] = [
  { value: "RFQ", label: "RFQ — Request for Quotation" },
  { value: "RFP", label: "RFP — Request for Proposal" },
  { value: "RFI", label: "RFI — Request for Information" },
  { value: "ITT", label: "ITT — Invitation to Tender" },
  { value: "RFT", label: "RFT — Request for Tender" },
  { value: "EOI", label: "EOI — Expression of Interest" },
  { value: "OTHER", label: "Other" },
];

export type TenderStatus =
  | "draft"
  | "under_review"
  | "sourcing"
  | "comparing"
  | "selected"
  | "submitted";

export const TENDER_STATUSES: { value: TenderStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "under_review", label: "Under Review" },
  { value: "sourcing", label: "Sourcing" },
  { value: "comparing", label: "Comparing" },
  { value: "selected", label: "Selected" },
  { value: "submitted", label: "Submitted" },
];

export type TenderDocType =
  | "specification"
  | "boq"
  | "technical"
  | "terms"
  | "other"
  | "final_quotation"
  | "submission_document";

export const TENDER_DOC_TYPES: { value: TenderDocType; label: string }[] = [
  { value: "specification", label: "Specification PDF" },
  { value: "boq", label: "BOQ" },
  { value: "technical", label: "Technical Requirements" },
  { value: "terms", label: "Terms and Conditions" },
  { value: "other", label: "Other Supporting Documents" },
];

export const SUBMISSION_DOC_TYPES: { value: TenderDocType; label: string }[] = [
  { value: "final_quotation", label: "Final Quotation" },
  { value: "submission_document", label: "Submission Document" },
];

export interface TenderDocumentItem {
  id: number;
  doc_type: TenderDocType;
  doc_type_display?: string;
  title: string;
  file: string;
  uploaded_at: string;
}

export interface RequirementSpecificationItem {
  id?: number;
  attribute: number;
  attribute_name?: string;
  attribute_code?: string;
  unit?: string;
  value_text: string;
  value_json?: unknown;
  is_mandatory: boolean;
}

export interface RequirementCertificateItem {
  id?: number;
  approval_requirement?: number | null;
  certificate_name: string;
  is_mandatory: boolean;
}

export interface CandidateProductItem {
  id: number;
  requirement: number;
  product: number;
  product_name: string;
  product_sku: string;
  product_code?: string;
  notes: string;
  added_at: string;
}

export interface TenderProductSelectionItem {
  id: number;
  requirement: number;
  product: number;
  product_name: string;
  product_sku: string;
  product_code?: string;
  supplier_offer?: number | null;
  supplier_name?: string | null;
  offer_unit_price?: string | null;
  offer_currency?: string | null;
  selected_quantity: string;
  compliance_notes: string;
  selected_at: string;
}

export interface SelectionQuantitySummary {
  required_quantity: string;
  selected_quantity: string;
  remaining_quantity: string;
  is_fully_mapped: boolean;
  is_partially_mapped?: boolean;
  is_split: boolean;
}

export interface TenderRequirementRecord {
  id: number;
  tender: number;
  boq_number: string;
  required_product_name: string;
  category: number;
  category_name?: string;
  classification: number | null;
  classification_name?: string | null;
  quantity: string;
  uom: string;
  product_summary: string;
  delivery_period: string;
  warranty: string;
  delivery_address: string;
  buyer_target_price: string | null;
  standards_notes: string;
  specifications: RequirementSpecificationItem[];
  certificates: RequirementCertificateItem[];
  candidate_products: CandidateProductItem[];
  selections: TenderProductSelectionItem[];
  selection_summary?: SelectionQuantitySummary;
}

export interface TenderRecord {
  id: number;
  buyer_portal: number;
  buyer_company: string;
  buyer_country?: string;
  buyer_location?: string;
  tender_number: string;
  tender_type: TenderType;
  tender_type_display?: string;
  title: string;
  description: string;
  reference_url: string;
  issued_date: string | null;
  deadline_date: string | null;
  currency: string;
  source_method: string;
  status: TenderStatus;
  status_display?: string;
  documents: TenderDocumentItem[];
  requirements: TenderRequirementRecord[];
  created_at: string;
  updated_at: string;
}

export interface CreateTenderRequirementPayload {
  boq_number: string;
  required_product_name: string;
  category: number;
  classification?: number | null;
  quantity: string;
  uom?: string;
  product_summary?: string;
  delivery_period?: string;
  warranty?: string;
  delivery_address?: string;
  buyer_target_price?: string | null;
  standards_notes?: string;
  specifications?: {
    attribute: number;
    value_text: string;
    value_json?: unknown;
    is_mandatory: boolean;
  }[];
  certificates?: {
    approval_requirement?: number | null;
    certificate_name: string;
    is_mandatory: boolean;
  }[];
}

export interface CreateTenderPayload {
  buyer_portal: number;
  tender_number: string;
  tender_type: TenderType;
  title: string;
  description?: string;
  reference_url?: string;
  issued_date?: string | null;
  deadline_date?: string | null;
  currency?: string;
  source_method?: string;
  status?: TenderStatus;
  requirements?: CreateTenderRequirementPayload[];
}

export interface CategoryTemplateAttribute {
  id: number;
  name: string;
  code: string;
  unit: string;
  data_type: CategoryAttribute["data_type"];
  input_type: string;
  options: string[];
  is_required: boolean;
}

export interface CategoryTemplateCertificate {
  id: number;
  name: string;
  approval_code: string;
  authority_name: string;
  country_name?: string;
  is_mandatory: boolean;
}

export interface CategoryRequirementTemplate {
  category_id: number;
  attributes: CategoryTemplateAttribute[];
  certificates: CategoryTemplateCertificate[];
}

export interface CandidateSearchItem {
  id: number;
  product_name: string;
  product_sku: string;
  product_code?: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  unit_price: string | null;
  currency: string;
  is_candidate: boolean;
  is_selected: boolean;
}

export interface CandidateSearchResponse {
  requirement_id: number;
  boq_number: string;
  count: number;
  results: CandidateSearchItem[];
}

export interface QuickCreateSupplierProductPayload {
  product_name: string;
  product_code: string;
  description?: string;
  classification_id?: number | null;
  supplier_id?: number | null;
  manufacturer_name?: string;
  model_number?: string;
  unit_price?: string | null;
  currency?: string;
  delivery_days?: number | null;
  warranty_period?: string;
  notes?: string;
}

export interface ComplianceSheetSelectionItem {
  selection_id: number;
  product_id: number;
  product_sku: string;
  product_name: string;
  manufacturer_name: string | null;
  supplier_offer_id?: number | null;
  supplier_name?: string | null;
  unit_price: string | null;
  currency: string;
  selected_quantity: string;
  compliance_notes: string;
}

export interface ComplianceSheetBoqRow {
  requirement_id: number;
  boq_number: string;
  required_product_name: string;
  category: string;
  classification: string | null;
  quantity: string;
  uom: string;
  specifications: {
    attribute: string;
    unit: string;
    required_value: unknown;
    is_mandatory: boolean;
  }[];
  required_certificates: {
    certificate_name: string;
    is_mandatory: boolean;
  }[];
  selections: ComplianceSheetSelectionItem[];
  selection_summary: SelectionQuantitySummary;
  is_mapped: boolean;
  has_selections: boolean;
}

export interface TenderComplianceSheet {
  tender_id: number;
  tender_number: string;
  title: string;
  status: TenderStatus;
  buyer_company: string;
  documents_count: number;
  total_boq_items: number;
  mapped_boq_items: number;
  partially_mapped_boq_items: number;
  items: ComplianceSheetBoqRow[];
}

export interface TenderResponsePackage {
  tender_id: number;
  tender_number: string;
  tender_type?: TenderType;
  status: TenderStatus;
  submission_mode: string;
  compliance_sheet: TenderComplianceSheet;
  selected_product_ids: number[];
  tender_documents: {
    id: number;
    doc_type: TenderDocType;
    doc_type_display: string;
    title: string;
    file_url: string | null;
  }[];
  submission_documents?: {
    id: number;
    doc_type: TenderDocType;
    doc_type_display: string;
    title: string;
    file_url: string | null;
  }[];
  product_certificates: {
    id: number;
    product_id: number;
    product_sku: string;
    certificate_name: string;
    certificate_number: string;
    issued_by: string;
    expiry_date: string | null;
    has_file: boolean;
    file_url: string | null;
  }[];
  product_documents: {
    id: number;
    product_id: number;
    product_sku: string;
    title: string;
    document_type: ProductDocumentType;
    document_type_display: string;
    file_url: string | null;
  }[];
  required_sections: {
    document: string;
    source: string;
  }[];
}
