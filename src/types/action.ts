export type UserRole = 'admin' | 'commercial' | 'hr' | 'promoter';

export interface UserProfile {
  id: string;
  tenantId: string; // CPF do Admin Master proprietário da base
  role: UserRole;
  name: string;
  cpf: string; // CPF (11 dígitos para promotores) ou identificador de login para acessos internos
  login?: string; // Identificador de login (ex: ADMIN, comercial, RH)
  password: string;
  mustChangePassword?: boolean;
  passwordChangedAt?: string;
  phone: string;
  region: string;
  active: boolean;
  createdAt: string;
}

export interface PDV {
  id: string;
  tenantId: string;
  fantasyName: string;
  legalName: string;
  cnpj: string;
  chain: string; // Bandeira / Rede
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  toleranceMeters: number;
  createdAt: string;
}

export interface Supplier {
  id: string;
  tenantId: string;
  name: string; // Nome Fantasia
  legalName: string;
  cnpj: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  active: boolean;
  createdAt: string;
}

export interface ProductClientStock {
  pdvId: string;
  minStock?: number;
  idealStock: number;
}

export interface Product {
  id: string;
  tenantId: string;
  supplierId: string;
  sku: string;
  erpCode?: string;
  ean: string;
  name: string;
  category: string;
  unit: string; // UN, CX, PCT, FD
  minStock: number;
  idealStock: number;
  clientStockTargets?: ProductClientStock[];
  unitPrice: number;
  active: boolean;
  createdAt: string;
}

export type SurveyFieldType =
  | 'number'
  | 'expiry_date'
  | 'boolean'
  | 'multiple_choice'
  | 'text'
  | 'photo';

export interface SurveyField {
  id: string;
  label: string;
  type: SurveyFieldType;
  required: boolean;
  options?: string[];
  photoCategory?: string;
}

export interface SurveyTemplate {
  id: string;
  tenantId: string;
  supplierId?: string;
  supplierName?: string;
  surveyCategory?: 'standard' | 'competitor';
  enableBarcodeProductScan?: boolean;
  title: string;
  description: string;
  fields: SurveyField[];
  linkedPdvIds: string[];
  createdAt: string;
}

export interface RouteStop {
  pdvId: string;
  order: number;
  surveyTemplateIds: string[];
}

export interface RoutePlan {
  id: string;
  tenantId: string;
  promoterId: string;
  date: string; // YYYY-MM-DD
  weekdayLabel?: string;
  stops: RouteStop[];
  createdAt: string;
}

export type VisitStatus = 'pending' | 'in_progress' | 'completed';

export interface GeoPoint {
  latitude: number;
  longitude: number;
  accuracy?: number;
  capturedAt: string;
}

export interface PhotoEvidence {
  fieldId: string;
  category: string;
  label: string;
  dataUrl: string; // JPEG com marca d'água aplicada
  capturedAt: string;
}

export interface SurveyResponseValue {
  fieldId: string;
  fieldLabel: string;
  fieldType: SurveyFieldType;
  value: string | number | boolean | null;
}

export interface ProductSurveyEntry {
  id: string;
  productId: string;
  sku: string;
  erpCode?: string;
  ean: string;
  productName: string;
  supplierName?: string;
  unit: string;
  scannedAt: string;
  stockGondola: number;
  stockDeposito: number;
  expiryDate?: string;
  responses: SurveyResponseValue[];
}

export interface CompetitorSurveyEntry {
  id: string;
  ean: string;
  matchedProductId?: string;
  productName: string;
  brandOrCompetitor?: string;
  price: number;
  hasExtraPoint: boolean;
  extraPointLocation?: string;
  photoDataUrl?: string;
  capturedAt: string;
}

export interface OrderSuggestionItem {
  productId: string;
  sku: string;
  erpCode?: string;
  productName: string;
  supplierId: string;
  supplierName: string;
  unit: string;
  collectedStock: number;
  minStock: number;
  idealStock: number;
  suggestedQty: number;
  unitPrice: number;
  hasClientCustomTarget?: boolean;
}

export interface OrderSuggestion {
  items: OrderSuggestionItem[];
  managerName: string;
  managerSignatureDataUrl?: string;
  signedAt?: string;
  notes?: string;
}

export interface VisitExecution {
  id: string;
  tenantId: string;
  routeId: string;
  promoterId: string;
  promoterName: string;
  promoterCpf: string;
  pdvId: string;
  pdvName: string;
  pdvChain: string;
  pdvCityState: string;
  pdvCnpj: string;
  pdvToleranceMeters?: number;
  date: string; // YYYY-MM-DD
  order: number;
  status: VisitStatus;
  locked: boolean; // Regra crítica: BLOQUEADA / ENVIADA após envio
  lockedAt?: string;
  checkInAt?: string;
  checkInGeo?: GeoPoint;
  checkInDistanceMeters?: number;
  checkInGpsSimulated?: boolean;
  checkOutAt?: string;
  checkOutGeo?: GeoPoint;
  checkOutGpsSimulated?: boolean;
  durationMinutes?: number;
  surveyTemplateId: string;
  surveyTitle: string;
  surveyCategory?: 'standard' | 'competitor';
  supplierId?: string;
  supplierName?: string;
  responses: SurveyResponseValue[];
  photos: PhotoEvidence[];
  productEntries?: ProductSurveyEntry[];
  competitorEntries?: CompetitorSurveyEntry[];
  orderSuggestion?: OrderSuggestion;
  synced: boolean;
}

export interface SyncQueueItem {
  id: string;
  entity:
    | 'visit'
    | 'pdv'
    | 'promoter'
    | 'route'
    | 'survey'
    | 'supplier'
    | 'product';
  action: 'upsert' | 'delete';
  payloadId: string;
  createdAt: string;
}

export interface AdminSyncMeta {
  tenantId: string;
  adminVersion: number;
  lastUpdatedAt: string;
  lastUpdatedSummary: string;
}

export interface PromoterSyncState {
  promoterId: string;
  tenantId: string;
  syncedAdminVersion: number;
  lastSyncedAt: string;
}

export interface SyncStatusSummary {
  latestAdminVersion: number;
  syncedAdminVersion: number;
  syncRequired: boolean;
  adminPulledFromServer?: boolean;
  visitsUpdatedFromServer?: boolean;
  lastUpdatedAt: string;
  lastUpdatedSummary: string;
  lastSyncedAt?: string;
}

