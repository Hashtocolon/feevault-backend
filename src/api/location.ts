import Geolocation from '@react-native-community/geolocation';
import {PermissionsAndroid, Platform} from 'react-native';

export type Coordinates = {latitude: number; longitude: number};

async function askPermission() {
  if (Platform.OS !== 'android') {
    return true;
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** One GPS fix for a request, or null when permission or GPS is missing. */
export async function currentPosition(): Promise<Coordinates | null> {
  if (!(await askPermission())) {
    return null;
  }
  return new Promise(resolve =>
    Geolocation.getCurrentPosition(
      ({coords}) =>
        resolve({latitude: coords.latitude, longitude: coords.longitude}),
      () => resolve(null),
      {enableHighAccuracy: true, timeout: 15000, maximumAge: 30000},
    ),
  );
}
