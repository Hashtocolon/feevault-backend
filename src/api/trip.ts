import {FormError} from './form';
import {getSession, updateSession} from './session';

/** The trip the driver is working on. Submits stop here when there is none. */
export function activeTripId() {
  const {tripId} = getSession();
  if (!tripId) {
    throw new FormError(
      'No active trip. Open Home to load your trip, or accept an offer first.',
    );
  }
  return tripId;
}

export function setActiveTrip(tripId: string | null) {
  updateSession({tripId});
}
