/**
 * Backend address from the API spec.
 *
 * On a phone connected by USB, run `adb reverse tcp:5000 tcp:5000` once, so
 * that localhost on the phone reaches the backend on this PC. Without USB,
 * replace localhost with the PC's Wi-Fi IP, for example
 * http://192.168.1.20:5000/api/v1.
 */
export const API_BASE_URL = 'http://localhost:5000/api/v1';

/** A request that takes longer than this fails with a timeout message. */
export const REQUEST_TIMEOUT_MS = 30000;
