/**
 * One function per endpoint in the Zoop Driver App API spec (Phase 1 FTL).
 * Paths are relative to API_BASE_URL. Multipart endpoints take plain values
 * and picked files; toFormData() turns them into form data.
 */
import {api, toFormData, tripPath} from './client';
import type {PartnerRole, SessionUser} from './session';

type Fields = Record<string, unknown>;
type WithNextStep = {nextStep?: string};

// ---- 1. Authentication & session ----------------------------------------

export type VerifyOtpData = {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
};

export const auth = {
  sendOtp: (mobileNumber: string) =>
    api.publicPost<{expiresInSeconds?: number}>('/auth/otp/send', {
      mobileNumber,
      role: 'driver',
    }),
  verifyOtp: (mobileNumber: string, otp: string) =>
    api.publicPost<VerifyOtpData>('/auth/otp/verify', {
      mobileNumber,
      otp,
      role: 'driver',
    }),
  resendOtp: (mobileNumber: string) =>
    api.publicPost<{expiresInSeconds?: number}>('/auth/otp/resend', {
      mobileNumber,
      role: 'driver',
    }),
  logout: () => api.post('/auth/logout'),
};

// ---- 2–8. Onboarding: role, fleet link, KYC, verification ---------------

export type CheckStatus = 'VERIFIED' | 'UNDER_REVIEW' | 'REJECTED' | string;

export type VerificationStatus = {
  overallStatus: 'UNDER_REVIEW' | 'ACTION_REQUIRED' | 'ACTIVATED' | string;
  canGoOnline: boolean;
  checklist: Partial<
    Record<
      | 'personalKyc'
      | 'vehicleKyc'
      | 'hygieneReefer'
      | 'bankPennyDrop'
      | 'backgroundCheck',
      CheckStatus
    >
  >;
  rejectedSections: {
    section: string;
    title: string;
    adminRemarks: string;
    fixScreen: string;
  }[];
  adminMessage?: string;
  supportPhone?: string;
};

export const onboarding = {
  selectRole: (partnerRole: PartnerRole) =>
    api.post<WithNextStep & {partnerRole: PartnerRole}>(
      '/driver/profile/role',
      {partnerRole},
    ),
  linkFleet: (body: {fleetCode?: string; ownerMobileNumber?: string}) =>
    api.post<WithNextStep & {fleetName?: string; linkStatus?: string}>(
      '/driver/fleet/link',
      body,
    ),
  personalKyc: (fields: Fields) =>
    api.post<WithNextStep>('/driver/kyc/personal', toFormData(fields)),
  vehicleKyc: (fields: Fields) =>
    api.post<WithNextStep & {vehicleId?: string}>(
      '/driver/kyc/vehicle',
      toFormData(fields),
    ),
  reeferHygiene: (fields: Fields) =>
    api.post<WithNextStep>('/driver/kyc/reefer-hygiene', toFormData(fields)),
  bank: (body: Fields) => api.post<WithNextStep>('/driver/kyc/bank', body),
  backgroundCheck: (fields: Fields) =>
    api.post<WithNextStep>(
      '/driver/kyc/background-check',
      toFormData(fields),
    ),
  verificationStatus: () =>
    api.get<VerificationStatus>('/driver/profile/verification-status'),
};

// ---- 9. Home & duty -----------------------------------------------------

export type ComplianceAlert = {
  documentType: string;
  title: string;
  expiryDate: string;
  daysRemaining: number;
  status: string;
};

export type Dashboard = {
  dutyStatus: 'ONLINE' | 'OFFLINE';
  partnerStatus: string;
  assignedVehicle: {
    vehicleId: string;
    vehicleNumber: string;
    vehicleClass: string;
  } | null;
  monthlySummary: {
    netEarningsInr: number;
    completedTrips: number;
    onTimeDeliveryRatePercent: number;
    tempComplianceScorePercent: number;
  };
  activeTrip: {tripId: string; tripStatus?: string; [key: string]: unknown} | null;
  complianceAlerts: ComplianceAlert[];
};

export type DutyBody =
  | {
      isDutyOnline: true;
      latitude: number;
      longitude: number;
      batteryPercentage?: number;
    }
  | {isDutyOnline: false};

export const home = {
  dashboard: () => api.get<Dashboard>('/driver/dashboard'),
  setDuty: (body: DutyBody) =>
    api.patch<{dutyStatus: 'ONLINE' | 'OFFLINE'; currentLocationName?: string}>(
      '/driver/duty/status',
      body,
    ),
};

// ---- 10–11. Offers & assignment -----------------------------------------

export const offers = {
  accept: (tripId: string, body: Fields) =>
    api.post<WithNextStep>(tripPath(tripId, '/accept'), body),
  decline: (tripId: string, body: Fields) =>
    api.post(tripPath(tripId, '/decline'), body),
  confirmAssignment: (tripId: string, body: Fields) =>
    api.post<WithNextStep & {status?: string}>(
      tripPath(tripId, '/confirm-assignment'),
      body,
    ),
  /** Fleet owner assigns a vehicle and driver to an offered trip. */
  ownerAssign: (tripId: string, body: {vehicleId: string; driverId: string}) =>
    api.post(`/fleet/trips/${encodeURIComponent(tripId)}/assign`, body),
};

// ---- 12–22. Pre-trip, pickup, transit, emergency -------------------------

const tripForm =
  (rest: string) =>
  (tripId: string, fields: Fields) =>
    api.post<WithNextStep & Fields>(tripPath(tripId, rest), toFormData(fields));

const tripJson =
  (rest: string) =>
  (tripId: string, body: Fields) =>
    api.post<WithNextStep & Fields>(tripPath(tripId, rest), body);

export type LiveStatus = {
  tripId: string;
  tripStatus: string;
  progressPercent: number;
  currentLocationName?: string;
  estimatedArrivalTimestamp?: string;
  compartments: {
    compartmentNumber: number;
    zoneName: string;
    currentTempCelsius: number;
    targetTempCelsius: number;
    tempStatus: string;
    doorStatus: string;
    iotSignalStatus: string;
  }[];
  ewayBill?: {
    ewbNumber: string;
    status: string;
    hoursRemaining: number;
    extensionAlert: boolean;
  };
  milestones: {step: number; label: string; status: string}[];
};

export const trips = {
  pretripChecklist: tripForm('/pretrip-checklist'),
  precoolingStatus: tripForm('/precooling/status'),
  precoolingAbort: tripForm('/precooling/abort'),
  compartmentLayout: tripForm('/compartment-layout'),
  pickupArrival: tripForm('/pickup/arrival'),
  cargoCheck: tripForm('/pickup/cargo-check'),
  cargoRefusal: tripForm('/pickup/cargo-refusal'),
  loading: tripForm('/pickup/loading'),
  shipperSignoff: tripForm('/pickup/signoff'),
  liveStatus: (tripId: string) =>
    api.get<LiveStatus>(tripPath(tripId, '/live-status')),
  checkpoint: tripForm('/checkpoint'),
  manualTemperature: tripForm('/temperature/manual-log'),
  sos: tripForm('/emergency/sos'),
};

// ---- 23–32. Delivery ----------------------------------------------------

export type DeliveryOutcome =
  | 'FULL_ACCEPTANCE'
  | 'PARTIAL_ACCEPTANCE'
  | 'EXCURSION_CLAIM'
  | 'FULL_REJECTION'
  | 'FAILED_DELIVERY';

export type Disposition = {
  opsDispositionTicketId: string;
  opsAgentName?: string;
  dispositionInstruction: string;
  dispositionInstructionNote?: string;
  coldStoreAddress?: string;
  coldStoreContactNumber?: string;
  dispositionDeadlineTimestamp?: string;
  dispositionDeadlineNote?: string;
  reeferMustStayOn?: boolean;
};

export const delivery = {
  arrival: tripJson('/delivery/arrival'),
  handoverEvidence: tripForm('/delivery/handover-evidence'),
  outcome: (tripId: string, deliveryOutcome: DeliveryOutcome) =>
    api.patch<WithNextStep>(tripPath(tripId, '/delivery/outcome'), {
      deliveryOutcome,
      outcomeSelectedTimestamp: new Date().toISOString(),
    }),
  /** Used for all five outcomes; deliveryOutcome picks the variant. */
  pod: tripForm('/delivery/pod'),
  disposition: (tripId: string) =>
    api.get<Disposition>(tripPath(tripId, '/delivery/disposition')),
  acknowledgeDisposition: tripJson('/delivery/disposition-ack'),
  submitEpod: tripJson('/delivery/epod/submit'),
};

// ---- 33–36. Expenses, rating, earnings ----------------------------------

export type ExpenseList = {
  expenses: {
    expenseId: string;
    expenseType: string;
    amountInr: number;
    vendorName?: string;
    expenseDate: string;
    status: string;
  }[];
  totalExpenseClaimInr: number;
  approvedReimbursementsInr: number;
  pendingApprovalInr: number;
};

export type Settlement = {
  tripId: string;
  route?: string;
  commercials: {
    baseFreightInr: number;
    reeferSurchargeInr: number;
    approvedTollsInr: number;
    approvedExpensesInr: number;
    detentionCompensationInr: number;
    tempComplianceBonusInr: number;
    grossEarningsInr: number;
  };
  deductions: {
    platformCommissionInr: number;
    tdsInr: number;
    fuelAdvanceDeductedInr: number;
    disputedHoldAmountInr: number;
    totalDeductionsInr: number;
  };
  settlement: {
    netPayableInr: number;
    payoutStatus: string;
    payoutUtrNumber?: string;
  };
};

export type Statements = {
  month: string;
  summary: {
    totalNetPayoutInr: number;
    completedTripsCount: number;
    averageTripEarningInr: number;
    totalTdsDeductedInr: number;
    pendingOnHoldAmountInr: number;
  };
  settlements: {
    settlementId: string;
    tripId: string;
    completedDate: string;
    lane: string;
    netAmountInr: number;
    payoutStatus: string;
  }[];
};

export const finance = {
  addExpense: tripForm('/expenses'),
  expenses: (tripId: string) =>
    api.get<ExpenseList>(tripPath(tripId, '/expenses')),
  rate: tripJson('/rating'),
  settlement: (tripId: string) =>
    api.get<Settlement>(tripPath(tripId, '/settlement')),
  statements: (month: string, status = 'ALL', page = 1, limit = 20) =>
    api.get<Statements>('/driver/statements', {month, status, page, limit}),
  exportStatement: (month: string, format: 'PDF' | 'CSV') =>
    api.post<{downloadUrl: string; expiresInMinutes?: number}>(
      '/driver/statements/export',
      {month, format},
    ),
};

// ---- 37–38. Vehicle & compliance ----------------------------------------

export type VehicleDetails = {
  vehicle: {
    vehicleId: string;
    registrationNumber: string;
    vehicleClassLabel?: string;
    payloadCapacityKg?: number;
    currentOdometerKm?: number;
    fastag?: {balanceInr: number; isLowBalance: boolean};
  };
  reeferUnit?: {
    brand: string;
    model: string;
    minTempCapabilityCelsius: number;
    maxTempCapabilityCelsius: number;
    calibration?: {validUntil: string; daysRemaining: number; status: string};
  };
  telematicsHealth?: {
    primaryHardwareTracker?: {connectionStatus: string; batteryPercentage: number};
  };
  maintenance?: {lastServiceDate?: string; kmRemainingToService?: number; status: string};
};

export type ComplianceDocument = {
  documentCode: string;
  documentName: string;
  certificateNumber?: string;
  expiryDate: string;
  daysRemaining: number;
  status: 'VALID' | 'DUE_SOON' | 'EXPIRED' | string;
  isMandatory: boolean;
};

export type ComplianceCalendar = {
  vehicleNumber: string;
  overallComplianceStatus: string;
  isDispatchLocked: boolean;
  lockoutReason: string | null;
  documents: ComplianceDocument[];
};

export const vehicle = {
  details: () => api.get<VehicleDetails>('/driver/vehicle'),
  complianceCalendar: () =>
    api.get<ComplianceCalendar>('/driver/compliance/calendar'),
  renewDocument: (fields: Fields) =>
    api.post('/driver/compliance/documents/renew', toFormData(fields)),
};

// ---- 39. Fleet owner ----------------------------------------------------

export type FleetOverview = {
  fleetName: string;
  fleetCode: string;
  summary: {
    totalVehicles: number;
    availableVehicles: number;
    inTransitVehicles: number;
    maintenanceHoldVehicles: number;
    totalDrivers: number;
    activeDriversOnline: number;
  };
  vehicles: {
    vehicleId: string;
    registrationNumber: string;
    vehicleClassLabel?: string;
    status: string;
    currentDriver?: {driverId: string; name: string} | null;
    lastKnownLocation?: string;
  }[];
  drivers: {
    driverId: string;
    name: string;
    mobileNumber: string;
    isOnline: boolean;
    assignedVehicleNumber: string | null;
    kycStatus: string;
  }[];
};

export const fleet = {
  overview: () => api.get<FleetOverview>('/fleet/overview'),
  inviteDriver: (body: Fields) => api.post('/fleet/drivers/invite', body),
  assignDriver: (vehicleId: string, body: Fields) =>
    api.post(
      `/fleet/vehicles/${encodeURIComponent(vehicleId)}/assign-driver`,
      body,
    ),
};

// ---- 40. Profile & settings ---------------------------------------------

export type Consents = {
  locationWhileOnline: boolean;
  backgroundLocationDuringTrip: boolean;
  pushNotifications: boolean;
  whatsappUpdates: boolean;
};

export type Profile = {
  profile: {
    fullName: string;
    mobileNumber: string;
    partnerRole: PartnerRole;
    partnerRoleLabel?: string;
    preferredLanguage?: string;
  };
  emergencyContact?: {
    contactName: string;
    relationship: string;
    contactPhone: string;
  };
  linkedFleet?: {fleetName: string; fleetCode: string} | null;
  dpdpConsents?: Consents;
  support?: {
    opsDeskPhone?: string;
    emergencyHighwaySosPhone?: string;
    supportEmail?: string;
  };
};

export const account = {
  profile: () => api.get<Profile>('/driver/profile'),
  updateConsent: (body: Partial<Consents>) =>
    api.patch('/driver/profile/consent', body),
  updatePreferences: (body: Fields) =>
    api.patch('/driver/profile/preferences', body),
};
