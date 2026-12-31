export type Language = 'en' | 'hi';

export type UserRole =
  | 'super_admin'
  | 'dept_officer'
  | 'ward_officer'
  | 'field_surveyor'
  | 'auditor';

export type TaxType =
  | 'property'
  | 'water'
  | 'electricity'
  | 'road'
  | 'land'
  | 'other';

export type PropertyType =
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'institutional'
  | 'sensitive';

export type PaymentStatus = 'paid' | 'partial' | 'unpaid' | 'exempt';

export type ConfidenceLevel = 'estimated' | 'partially_verified' | 'verified';

export type ViewMode = 'payment' | 'property_type' | 'tax_type' | 'combined';

export type MapProviderId = 'google' | 'mapbox' | 'osm';

export type DashboardTab =
  | 'map'
  | 'dashboard'
  | 'properties'
  | 'import'
  | 'audit'
  | 'specs';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  mode: 'UPI' | 'BHIM' | 'Card' | 'NetBanking' | 'Cash';
  receiptNo: string;
  taxType: TaxType;
}

export interface TaxAccount {
  taxType: TaxType;
  amountDue: number;
  amountPaid: number;
  dueDate: string;
  lastPaymentDate: string | null;
  arrears: number;
  penalty: number;
  consumerNumber: string;
  financialYear: string;
  paymentHistory: PaymentRecord[];
}

export interface SurveyLog {
  id: string;
  date: string;
  surveyor: string;
  note: string;
  confidenceAfter: ConfidenceLevel;
}

export interface PropertyCell {
  id: string;
  blockId: string;
  wardId: string;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  /** Four corner vertices in world coordinates (supports rotation) */
  polygon: LatLng[];
  propertyId: string | null;
  ownerName: string;
  address: string;
  landmark: string;
  propertyType: PropertyType;
  exemptReason?: string;
  sensitiveCategory?: string;
  confidence: ConfidenceLevel;
  estimatedRate: number;
  isManualOverride: boolean;
  lastSurveyDate: string | null;
  households: number;
  areaSqm: number;
  phoneMasked: string;
  waterConsumerNo: string;
  electricityConsumerNo: string;
  bhulekhKhataNo: string;
  documents: string[];
  taxAccounts: TaxAccount[];
  surveyLogs: SurveyLog[];
}

export interface Block {
  id: string;
  wardId: string;
  name: string;
  code: string;
  center: LatLng;
  widthMeters: number;
  heightMeters: number;
  rotationDeg: number;
  rows: number;
  cols: number;
  avgRateSqm: number;
  autoCalculatedRate: number;
  rateOverrideReason?: string;
  sampledCount: number;
  confidence: ConfidenceLevel;
  lastSurveyDate: string;
  assignedSurveyor: string;
  isUnmappedDenseArea: boolean;
  cells: PropertyCell[];
}

export interface Ward {
  id: string;
  wardNumber: number;
  name: string;
  nameHi: string;
  zone: string;
  population: number;
  households: number;
  center: LatLng;
  boundary: LatLng[];
  isDenseOldCity: boolean;
  assignedOfficer: string;
}

export interface UserSession {
  role: UserRole;
  name: string;
  title: string;
  assignedTaxType?: TaxType;
  assignedWardIds?: string[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  action:
    | 'login'
    | 'view'
    | 'edit'
    | 'create_block'
    | 'subdivide'
    | 'merge'
    | 'split'
    | 'rate_override'
    | 'payment'
    | 'export'
    | 'reminder'
    | 'notice'
    | 'import';
  target: string;
  detail: string;
}

export interface FilterState {
  search: string;
  wardId: string;
  taxType: TaxType | 'all';
  propertyType: PropertyType | 'all' | 'special_exempt';
  paymentStatus: PaymentStatus | 'all';
  minDue: number;
  maxDue: number;
  financialYear: string;
  overdueDays: number;
}

export interface ColorConfig {
  paid: string;
  partial: string;
  unpaid: string;
  exempt: string;
  residential: string;
  commercial: string;
  industrial: string;
  institutional: string;
  sensitive: string;
  patternsEnabled: boolean;
}

export interface TaxSummaryStats {
  totalProperties: number;
  households: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  exemptCount: number;
  totalDemand: number;
  totalCollected: number;
  totalArrears: number;
  totalPenalty: number;
  outstanding: number;
  efficiencyPct: number;
  byTaxType: Record<TaxType, { demand: number; collected: number; outstanding: number }>;
  byPropertyType: Record<PropertyType, number>;
  confidenceBreakdown: Record<ConfidenceLevel, number>;
}

export interface ExternalAdapterInfo {
  id: string;
  name: string;
  department: string;
  protocol: string;
  status: 'connected_mock' | 'sandbox';
  lastSync: string;
  recordsSynced: number;
}

export interface ImportValidationResult {
  kind: 'wards' | 'properties';
  totalRows: number;
  validCount: number;
  errors: { row: number; message: string }[];
  previewWards?: Ward[];
  previewCells?: Partial<PropertyCell>[];
}
