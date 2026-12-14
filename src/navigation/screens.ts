import type {ComponentType} from 'react';
import {
  LoginScreen,
  OtpScreen,
  RoleScreen,
  ProfileScreen,
  LicenceScreen,
  BackgroundScreen,
  FleetlinkScreen,
  VehicleScreen,
  HygieneScreen,
  ReeferScreen,
  BankScreen,
  ReviewScreen,
} from '../screens/onboarding';
import {HomeScreen, OfferScreen, AssignmentScreen} from '../screens/dispatch';
import {
  PretripScreen,
  PrecoolScreen,
  AbortScreen,
  CompartmentScreen,
} from '../screens/pretrip';
import {
  PickupScreen,
  CargoCheckScreen,
  RefusalScreen,
  LoadingScreen,
  ShipperSignoffScreen,
} from '../screens/pickup';
import {
  TripScreen,
  MapScreen,
  MilestoneScreen,
  TemperatureScreen,
  DoorlogScreen,
} from '../screens/transit';
import {
  EmergencyScreen,
  IncidentReeferScreen,
  IncidentVehicleScreen,
  IncidentAccidentScreen,
  IncidentTheftScreen,
  IncidentMedicalScreen,
} from '../screens/emergency';
import {
  DeliveryArrivalScreen,
  HandoverScreen,
  OutcomeScreen,
  PartialScreen,
  ClaimScreen,
  RejectionScreen,
  FailedScreen,
  PodScreen,
  CloseoutScreen,
  DispositionScreen,
} from '../screens/delivery';
import {
  ExpensesScreen,
  EarningsScreen,
  StatementsScreen,
} from '../screens/finance';
import {VehicleStatusScreen, ComplianceScreen} from '../screens/vehicle';
import {
  FleetScreen,
  InviteDriverScreen,
  AddVehicleScreen,
  AssignDriverScreen,
  AvailabilityScreen,
} from '../screens/fleet';
import {
  NotificationsScreen,
  OfflineScreen,
  SupportScreen,
  SettingsScreen,
} from '../screens/account';
import {IntroScreen} from '../screens/intro';
import type {AppScreenId, OnboardingId, TabId} from './routes';

export const onboardingScreens: Record<OnboardingId, ComponentType> = {
  splash: IntroScreen,
  login: LoginScreen,
  otp: OtpScreen,
  role: RoleScreen,
  profile: ProfileScreen,
  licence: LicenceScreen,
  background: BackgroundScreen,
  fleetlink: FleetlinkScreen,
  vehicle: VehicleScreen,
  hygiene: HygieneScreen,
  reefer: ReeferScreen,
  bank: BankScreen,
  review: ReviewScreen,
};

export const appScreens: Record<AppScreenId, ComponentType> = {
  assignment: AssignmentScreen,
  pretrip: PretripScreen,
  precool: PrecoolScreen,
  abort: AbortScreen,
  compartment: CompartmentScreen,
  pickup: PickupScreen,
  cargoCheck: CargoCheckScreen,
  refusal: RefusalScreen,
  loading: LoadingScreen,
  shipperSignoff: ShipperSignoffScreen,
  map: MapScreen,
  milestone: MilestoneScreen,
  temperature: TemperatureScreen,
  doorlog: DoorlogScreen,
  emergency: EmergencyScreen,
  incidentReefer: IncidentReeferScreen,
  incidentVehicle: IncidentVehicleScreen,
  incidentAccident: IncidentAccidentScreen,
  incidentTheft: IncidentTheftScreen,
  incidentMedical: IncidentMedicalScreen,
  deliveryArrival: DeliveryArrivalScreen,
  handover: HandoverScreen,
  outcome: OutcomeScreen,
  partial: PartialScreen,
  claim: ClaimScreen,
  rejection: RejectionScreen,
  failed: FailedScreen,
  pod: PodScreen,
  disposition: DispositionScreen,
  closeout: CloseoutScreen,
  expenses: ExpensesScreen,
  statements: StatementsScreen,
  vehicleStatus: VehicleStatusScreen,
  compliance: ComplianceScreen,
  fleet: FleetScreen,
  inviteDriver: InviteDriverScreen,
  addVehicle: AddVehicleScreen,
  assignDriver: AssignDriverScreen,
  availability: AvailabilityScreen,
  notifications: NotificationsScreen,
  offline: OfflineScreen,
  support: SupportScreen,
};

export const tabScreens: Record<TabId, ComponentType> = {
  home: HomeScreen,
  offer: OfferScreen,
  trip: TripScreen,
  earnings: EarningsScreen,
  settings: SettingsScreen,
};
