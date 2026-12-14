/** Screen ids and header titles, matching the design. */
export const onboardingTitles = {
  splash: 'Splash & welcome',
  login: 'Mobile login & OTP',
  otp: 'OTP verification',
  role: 'Partner role selection',
  profile: 'Personal profile & identity',
  licence: 'Driving licence verification',
  background: 'Background verification',
  fleetlink: 'Fleet linking & invitation',
  vehicle: 'Vehicle registration & documents',
  hygiene: 'Hygiene & sanitation',
  reefer: 'Reefer unit & calibration',
  bank: 'Bank account & UPI verification',
  review: 'Verification review & activation',
} as const;

export const appTitles = {
  assignment: 'Trip assignment confirmation',
  pretrip: 'Pre-trip inspection',
  precool: 'Pre-cooling',
  abort: 'Pre-cooling abort',
  compartment: 'Compartment layout confirmation',
  pickup: 'Pickup arrival & waiting timer',
  cargoCheck: 'Cargo inspection & refusal',
  refusal: 'Cargo refusal report',
  loading: 'Loading, counts & seal',
  shipperSignoff: 'Shipper OTP or signature',
  map: 'Live truck location map',
  milestone: 'Trip milestone update',
  temperature: 'Temperature log & manual fallback',
  doorlog: 'Door-open event & timer',
  emergency: 'SOS & emergency reporting',
  incidentReefer: 'Reefer failure report',
  incidentVehicle: 'Vehicle breakdown report',
  incidentAccident: 'Accident report',
  incidentTheft: 'Theft or hijack silent alert',
  incidentMedical: 'Medical emergency',
  deliveryArrival: 'Delivery arrival & compartment door',
  handover: 'Delivery temperature & proof',
  outcome: 'Receiver acceptance outcome',
  partial: 'Partial acceptance details',
  claim: 'Temperature excursion claim',
  rejection: 'Full cargo rejection',
  failed: 'Failed delivery & retry',
  pod: 'Digital proof of delivery',
  disposition: 'Ops instruction for cargo',
  closeout: 'Trip close-out & documents',
  expenses: 'Trip expenses & reimbursement',
  statements: 'Statements & deductions',
  vehicleStatus: 'My vehicle & compliance',
  compliance: 'Compliance calendar',
  fleet: 'Fleet owner workbench',
  inviteDriver: 'Invite driver to fleet',
  addVehicle: 'Add fleet vehicle',
  assignDriver: 'Assign driver & vehicle',
  availability: 'Availability calendar',
  notifications: 'Notifications',
  offline: 'Offline sync & pending events',
  support: 'Support & help',
} as const;

export const tabIds = [
  'home',
  'offer',
  'trip',
  'earnings',
  'settings',
] as const;

export type OnboardingId = keyof typeof onboardingTitles;
export type AppScreenId = keyof typeof appTitles;
export type TabId = (typeof tabIds)[number];
export type ScreenId = OnboardingId | AppScreenId | TabId;
