export type UserRole =
  | 'cmo'
  | 'super_admin'
  | 'hospital_admin'
  | 'pharmacist'
  | 'procurement_officer'
  | 'network_coordinator';

export type CanonicalRole =
  | 'super_admin'
  | 'hospital_admin'
  | 'pharmacist'
  | 'procurement_officer'
  | 'network_coordinator';

export type FacilityType =
  | 'district_hospital'
  | 'chc'
  | 'phc'
  | 'warehouse'
  | 'jan_aushadhi'
  | 'local_pharmacy';

export type RiskStatus = 'CRITICAL' | 'WARNING' | 'HEALTHY';

export type TransferStatus =
  | 'proposed'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'in_transit'
  | 'completed'
  | 'cancelled';

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'ordered'
  | 'in_transit'
  | 'received'
  | 'cancelled';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  roles?: CanonicalRole[];
  facility_id: string | null;
}

export interface Facility {
  id: string;
  hfr_code: string;
  name: string;
  type: FacilityType;
  district: string;
  lat: number;
  lng: number;
  has_cold_chain: boolean;
}

export interface Medicine {
  id: string;
  name: string;
  category: string;
  requires_cold_chain: boolean;
  unit_cost_inr: number;
  supplier_lead_time_days: number;
}

export interface InventoryBatch {
  id: string;
  facility_id: string;
  medicine_id: string;
  batch_number: string;
  quantity: number;
  expiry_date: string; // YYYY-MM-DD
  updated_at?: string;
}

export interface ConsumptionLog {
  id?: string;
  facility_id: string;
  medicine_id: string;
  date: string; // YYYY-MM-DD
  units_consumed: number;
}

export interface TransferOrder {
  id: string;
  donor_facility_id: string;
  recipient_facility_id: string;
  medicine_id: string;
  batch_id: string;
  quantity: number;
  status: TransferStatus;
  rupees_saved: number;
  ai_brief: AIBrief | null;
  notes?: string | null;
  created_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PurchaseOrderRecord {
  id: string;
  medicine_id: string;
  facility_id: string | null;
  supplier_name: string;
  quantity: number;
  estimated_cost_inr: number;
  lead_time_days: number;
  status: PurchaseOrderStatus;
  notes: string | null;
  created_by: string | null;
  approved_by: string | null;
  expected_delivery_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  recipient_role: string | null;
  facility_id: string | null;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AIBrief {
  rootCause: string;
  whyThisDonor: string;
  riskIfDelayed: string;
  formalTransferOrderText: string;
  source?: 'verified' | 'fallback';
  generatedBy?: 'openrouter' | 'deterministic-fallback' | 'fallback';
}

export interface SimulationOverrides {
  affectedFacilityIds: string[];
  medicineMultipliers: Record<string, number>;
  leadTimeDeltaDays?: number;
  disabledColdChainFacilityIds?: string[];
  scenarioSummary?: string;
}

export interface FacilityMedicineForecast {
  facilityId: string;
  facilityName: string;
  hfrCode: string;
  medicineId: string;
  medicineName: string;
  requiresColdChain: boolean;
  unitCostInr: number;
  leadTimeDays: number;
  currentStock: number;
  dailyBurnRate: number;
  daysOfStock: number;
  projectedStockoutDate: string | null;
  riskStatus: RiskStatus;
  safetyStock14Days: number;
  netSurplusUnits: number;
}

export interface ExpiryRiskItem {
  batchId: string;
  facilityId: string;
  facilityName: string;
  hfrCode: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  daysUntilExpiry: number;
  dailyBurnRate: number;
  daysToConsumeBatch: number;
  atRiskUnits: number;
  atRiskValueINR: number;
  status: 'WASTAGE_RISK' | 'SAFE';
}

export interface TransferProposal {
  id: string;
  donorFacilityId: string;
  donorFacilityName: string;
  donorHfrCode: string;
  recipientFacilityId: string;
  recipientFacilityName: string;
  recipientHfrCode: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  batchExpiryDate: string;
  daysUntilExpiry: number;
  isExpiringBatch: boolean;
  quantity: number;
  unitCostInr: number;
  rupeesSaved: number;
  distanceKm: number;
  stockoutDaysPrevented: number;
  donorDaysRemainingAfter: number;
  recipientDaysAfter: number;
  selectionReason?: string;
  rejectedAlternatives?: string[];
}

export interface PurchaseOrderDraft {
  id: string;
  medicineId: string;
  medicineName: string;
  requiresColdChain: boolean;
  leadTimeDays: number;
  unitCostInr: number;
  totalDailyBurnRate: number;
  totalCurrentStock: number;
  totalIncomingTransfers: number;
  recommendedOrderQty: number;
  estimatedCostInr: number;
  affectedFacilityCount: number;
  criticalFacilities: string[];
}

export interface NetworkKPIs {
  criticalStockoutsCount: number;
  expiryRiskBatchesCount: number;
  activeProposalsCount: number;
  totalWastagePreventedInr: number;
}

export interface NetworkAnalysisResult {
  forecasts: FacilityMedicineForecast[];
  expiryRisks: ExpiryRiskItem[];
  transferProposals: TransferProposal[];
  purchaseOrders: PurchaseOrderDraft[];
  kpis: NetworkKPIs;
}
