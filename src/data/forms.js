// Field helpers — keep form definitions compact and declarative.
const F = (label, placeholder = '', type = 'text') => ({ label, placeholder, type });
const S = (label, options) => ({ label, type: 'select', options });
const T = (label, placeholder = '') => ({ label, placeholder, type: 'textarea', full: true });

const VEHICLE_CLASSES = ['14 ft reefer', '17 ft reefer', '20 ft reefer'];
const CARGO = ['Vegetarian', 'Jain', 'Non-vegetarian', 'Seafood', 'Dairy', 'Bakery'];

export const FORMS = {
  booking: {
    title: 'Create FTL test booking',
    fields: [
      F('Customer', 'Customer name'), F('Pickup location', 'City / depot'),
      F('Drop location', 'City / depot'), F('Pickup date', '', 'date'),
      F('Pickup time window', '09:00–11:00'), S('Vehicle class', VEHICLE_CLASSES),
      S('Cargo category', ['Frozen meat', 'Seafood', 'Dairy', 'Ice cream', 'Bakery', 'Dry goods']),
      S('Temperature band', ['−18°C to −22°C', '−25°C', '+2°C to +8°C', '+15°C to +25°C']),
      F('Declared value ₹', '0', 'number'),
      T('Cargo / handling notes', 'Quantity, packaging, allergens, special handling'),
    ],
  },
  assign: {
    title: 'Manual vehicle allocation',
    fields: [
      F('Booking reference', 'RF-240829'),
      S('Eligible vehicle', ['KA-09-AB-1102 · 20 ft · Available', 'KA-22-XY-5541 · 17 ft · Available']),
      S('Driver', ['Imran Khan', 'Ramesh Kumar', 'Suresh B.']),
      F('Offer expiry seconds', '90', 'number'), F('Incentive ₹', '0', 'number'),
      F('Allocation reason', 'Wave timeout / manual allocation'),
    ],
    note: 'Validate capacity, temperature capability, route fit and hygiene certificate before assignment.',
  },
  rules: {
    title: 'Dispatch offer rules',
    fields: [
      F('Wave 1 vehicle count', '3', 'number'), F('Wave 1 timeout seconds', '90', 'number'),
      F('Wave 2 vehicle count', '5', 'number'), F('Wave 2 timeout seconds', '90', 'number'),
      F('Escalation after rounds', '2', 'number'), F('Hard-lane incentive ₹', '0', 'number'),
    ],
    note: 'Matching: location, capacity, temperature capability, hygiene validity, route fit and partner performance.',
  },
  incident: {
    title: 'Create incident',
    fields: [
      S('Incident type', ['Reefer failure', 'Vehicle breakdown', 'Accident', 'Theft / hijack', 'Medical emergency', 'Temperature excursion', 'GPS / sensor disconnect']),
      F('Trip reference', 'RF-240823'), S('Severity', ['Critical', 'High', 'Medium', 'Low']),
      S('Assigned response', ['Ops duty desk', 'Quality head', '24/7 duty manager']),
      F('Current location', 'GPS / address'),
      T('Incident details', 'Event, customer impact and immediate action'),
    ],
  },
  decision: {
    title: 'Record customer decision',
    fields: [
      F('Trip reference', 'RF-240823'),
      S('Decision', ['Continue to destination', 'Divert to nearest partner cold store', 'Reject at delivery', 'Call Ops desk']),
      T('Customer instruction', 'Record decision and consent'),
    ],
  },
  reassign: {
    title: 'Reassign vehicle / driver',
    fields: [
      F('Booking reference', 'RF-240823'),
      S('Reason', ['Breakdown', 'Reefer failure', 'Driver cancellation', 'Pre-cooling abort']),
      S('New vehicle', ['KA-09-AB-1102', 'KA-22-XY-5541']), S('New driver', ['Imran Khan', 'Ramesh Kumar']),
    ],
    note: 'Update e-way bill Part-B, extend validity if delayed, finalise LR and notify customer + fleet owner.',
  },
  reviewitem: {
    title: 'Add verification item',
    fields: [
      S('Queue', ['Partner documents', 'Customer / credit', 'Pharma licence']),
      F('Applicant / business'), F('Reference number'), S('Priority', ['Normal', 'Urgent']),
      T('Reviewer note'),
    ],
  },
  customer: {
    title: 'Add customer account',
    fields: [
      F('Legal business name'), F('GSTIN'), F('PAN'), F('Billing email', '', 'email'),
      F('Credit limit ₹', '0', 'number'), S('Payment terms', ['Prepaid', 'Net 7', 'Net 15', 'Net 30']),
    ],
  },
  partner: {
    title: 'Add transport partner',
    fields: [
      F('Partner / fleet name'), S('Partner type', ['Owner-cum-driver', 'Fleet owner', 'Driver under fleet']),
      F('PAN'), F('Bank / UPI reference'), F('Vehicle registration'), F('Reefer make / model'),
    ],
  },
  claim: {
    title: 'Register claim',
    fields: [
      F('Booking reference'), F('Customer'),
      S('Claim reason', ['Temperature excursion', 'Shortage', 'Damage', 'Seal tamper', 'Late delivery', 'Other']),
      F('Claim amount ₹', '0', 'number'), F('Claim window end', '', 'date'),
      T('Claim summary / evidence', 'Photos, logger data, POD and other evidence'),
    ],
  },
  ticket: {
    title: 'Create support ticket',
    fields: [
      F('Customer / partner'), F('Related booking'), F('Subject'),
      S('Priority', ['Normal', 'High', 'Urgent']),
      S('Assign to', ['Support Agent A', 'Ops desk', 'Finance desk', 'Quality desk']),
      T('Description'),
    ],
  },
  payout: {
    title: 'Create partner payout batch',
    fields: [
      F('Settlement period', '18 Nov 2026'), S('Payout cycle', ['Weekly', 'Per trip', 'Custom period']),
      S('Payout provider', ['RazorpayX', 'Cashfree', 'Bank transfer']), F('Batch reference', 'Auto-generated'),
    ],
    note: 'Include approved expenses, one-time commission deduction, rule-based TDS, incentives and penalties. Failed disbursements enter retry queue.',
  },
  alertrules: {
    title: 'Configure alert rules',
    fields: [
      S('Cargo category', ['Frozen meat / seafood', 'Ice cream', 'Dairy / chilled', 'Controlled ambient']),
      F('Warning duration min', '5', 'number'), F('Critical duration min', '10', 'number'),
      F('Door-open grace min', '3', 'number'), F('Defrost cycle window', 'Configured schedule'),
      S('Probe type', ['Air probe', 'Product probe', 'Both']),
    ],
    note: 'Do not treat defrost cycles or sensor disconnect as a genuine excursion without evaluating the rules.',
  },
  rescue: {
    title: 'Reefer rescue workflow',
    fields: [
      F('Trip reference', 'RF-240819'), F('Rescue radius km', '50', 'number'),
      S('Customer decision', ['Continue', 'Divert to cold store', 'Reject']),
      F('Rescue vehicle registration'),
      T('Transfer / cost notes', 'Cold store, rescue vehicle, cost responsibility and claim draft'),
    ],
  },
  seg: {
    title: 'Add segregation rule',
    fields: [
      S('Cargo A', CARGO), S('Cargo B', CARGO),
      S('Compatibility', ['Compatible', 'Separate compartment', 'Never share']), F('Condition'),
    ],
  },
  vehicle: {
    title: 'Add vehicle class',
    fields: [
      F('Class name'), F('Payload kg', '0', 'number'), F('Volume m³', '0', 'number'),
      F('Temperature range'), F('Compartments', '1', 'number'),
    ],
  },
  device: {
    title: 'Register telematics device',
    fields: [
      F('Device ID'), S('Vendor', ['GeoTracker']), F('Vehicle registration'),
      S('Sensor type', ['Air probe', 'Product probe', 'Air + product probe']), F('SIM / IMEI'),
    ],
  },
  role: {
    title: 'Add admin user',
    fields: [
      F('Name'), F('Corporate email', '', 'email'),
      S('Role', ['Operations', 'Verification', 'Quality', 'Finance', 'Support Agent', 'Super Admin']),
      S('MFA', ['Required']),
    ],
    note: 'Role-based access; high-risk changes require maker-checker approval.',
  },
};

export const REVIEW_FIELDS = [
  S('Decision', ['Approve', 'Reject', 'Request resubmission', 'Place on hold']),
  F('Reviewer reference'),
  T('Reason / notes', 'Reason for decision'),
];

export const CLAIM_FIELDS = [
  F('Evidence pack', 'Pickup temp · IoT log · door log · POD photos'),
  F('Requested amount', '₹48,000'),
  S('Decision', ['Approve full', 'Approve partial', 'Reject · cold chain unbroken', 'Request more evidence', 'Refer to insurer']),
  F('Approved amount ₹', '0', 'number'),
  T('Decision rationale', 'Temperature timeline, pickup condition, liability cap and evidence'),
];
