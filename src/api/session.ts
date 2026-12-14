/**
 * The signed-in session, kept in memory only. Closing the app signs the
 * driver out; add secure storage before release to keep them signed in.
 */
export type PartnerRole = 'DRIVER' | 'FLEET_OWNER' | 'OWNER_CUM_DRIVER';

export type SessionUser = {
  id: string;
  mobileNumber: string;
  role: string;
  isPhoneVerified: boolean;
  isProfileComplete: boolean;
  onboardingStep?: string;
  partnerRole?: PartnerRole;
};

/** Offer payload from the spec (API 10.1), delivered by push. */
export type TripOffer = {
  tripId: string;
  expiresInSeconds: number;
  route: {
    pickup: {address: string; window: string; deadheadDistanceKm: number};
    drop: {address: string; window: string; totalTripDistanceKm: number};
  };
  commercials: {
    netPartnerEarning: number;
    fuelAdvanceEligible?: number;
    freeDetentionWindowMinutes?: number;
    detentionHourlyRate?: number;
  };
  refrigeration: {
    coolingMode: string;
    targetTemperatureCelsius: number;
    allowedTempBandCelsius?: {min: number; max: number};
    preCoolingRequired?: boolean;
  };
  cargo: {
    category: string;
    totalWeightKg: number;
    packaging?: string;
  };
  compliance?: {ewayBillStatus?: string};
};

type Session = {
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  /** Trip the driver is working on, from the offer or the dashboard. */
  tripId: string | null;
  /** Vehicle registered in onboarding, needed by the reefer step. */
  vehicleId: string | null;
  /** The offer on screen, set when a dispatch offer arrives. */
  offer: TripOffer | null;
};

const empty: Session = {
  accessToken: null,
  refreshToken: null,
  user: null,
  tripId: null,
  vehicleId: null,
  offer: null,
};

let session: Session = {...empty};

export function getSession(): Readonly<Session> {
  return session;
}

export function updateSession(next: Partial<Session>) {
  session = {...session, ...next};
}

export function clearSession() {
  session = {...empty};
}
