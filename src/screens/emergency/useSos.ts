import {
  activeTripId,
  check,
  currentPosition,
  field,
  trips,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

type EmergencyType =
  | 'REEFER_FAILURE'
  | 'VEHICLE_BREAKDOWN'
  | 'ACCIDENT'
  | 'THEFT_HIJACK'
  | 'MEDICAL_EMERGENCY';

/** One line per filled field, as "Label: value". */
export function describe(lines: [string, string][]) {
  return lines
    .map(([name, text]) => [name, field.text(text)])
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n');
}

/**
 * Sends an SOS for the active trip with the driver's GPS position.
 * A silent alert shows no message, so nothing on screen gives it away.
 */
export function useSos(emergencyType: EmergencyType, isSilentAlert = false) {
  const {busy, run} = useSubmit();

  const send = (description: () => string, evidenceField?: string) =>
    run(async () => {
      const tripId = activeTripId();
      const position = await currentPosition();
      check(position, 'Turn on location so Ops can find you.');
      const {message} = await trips.sos(tripId, {
        emergencyType,
        isSilentAlert,
        currentLatitude: position.latitude,
        currentLongitude: position.longitude,
        incidentDescription: description() || undefined,
        evidenceMedia: evidenceField ? field.file(evidenceField) : undefined,
      });
      if (!isSilentAlert) {
        toast(message || 'SOS sent. Ops will call you now.');
      }
      go('trip');
    });

  return {busy, send};
}
