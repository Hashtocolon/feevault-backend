import {enterApp, go, startRegistration} from '../navigation/navigation';
import type {OnboardingId, ScreenId} from '../navigation/routes';
import type {SessionUser} from './session';

/** Backend nextStep / onboardingStep values and the screen for each. */
const stepScreens: Record<string, ScreenId> = {
  ROLE_SELECTION: 'role',
  LINK_FLEET: 'fleetlink',
  PERSONAL_KYC: 'profile',
  VEHICLE_KYC: 'vehicle',
  HYGIENE_REEFER_KYC: 'hygiene',
  BANK_PAYOUT_VERIFICATION: 'bank',
  BACKGROUND_CHECK: 'background',
  APPLICATION_REVIEW: 'review',
  PRE_TRIP_INSPECTION: 'pretrip',
  REEFER_PRECOOLING: 'precool',
  PICKUP_ARRIVAL: 'pickup',
  CARGO_CONDITION_CHECK: 'cargoCheck',
  CARGO_REFUSAL_DETAILS: 'refusal',
  LOADING: 'loading',
  SHIPPER_SIGNOFF: 'shipperSignoff',
  HIGHWAY_TRANSIT: 'trip',
  HANDOVER_EVIDENCE: 'handover',
  RECEIVER_OUTCOME: 'outcome',
  POD_FULL_ACCEPTANCE: 'pod',
  DISPOSITION: 'disposition',
  AWAIT_OPS_INSTRUCTION: 'disposition',
  AWAIT_OPS_REDELIVERY_INSTRUCTION: 'disposition',
  TRIP_EXPENSES: 'expenses',
  ADD_MORE_EXPENSES_OR_PROCEED_TO_RATING: 'closeout',
  VIEW_EARNINGS_SETTLEMENT: 'earnings',
};

const onboardingSteps = new Set<string>([
  'role',
  'profile',
  'licence',
  'background',
  'fleetlink',
  'vehicle',
  'hygiene',
  'reefer',
  'bank',
  'review',
]);

/** Opens the screen for the backend's nextStep, or the fallback. */
export function goToStep(nextStep: string | undefined, fallback: ScreenId) {
  go((nextStep && stepScreens[nextStep]) || fallback);
}

/** After the OTP: resume onboarding where the backend says, or open the app. */
export function routeAfterLogin(user: SessionUser) {
  const screen = user.onboardingStep
    ? stepScreens[user.onboardingStep]
    : undefined;
  if (screen && onboardingSteps.has(screen)) {
    startRegistration(screen as OnboardingId);
  } else if (user.isProfileComplete) {
    enterApp();
  } else {
    startRegistration('role');
  }
}
