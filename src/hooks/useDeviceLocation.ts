import Geolocation from '@react-native-community/geolocation';
import {useCallback, useEffect, useRef, useState} from 'react';
import {PermissionsAndroid, Platform} from 'react-native';
import {toast} from '../state/toastStore';

export type DevicePosition = {
  lat: number;
  lng: number;
  accuracy: number;
  at: Date;
};

async function hasPermission() {
  if (Platform.OS !== 'android') {
    return true; // iOS asks when the watch starts.
  }
  const {ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION} =
    PermissionsAndroid.PERMISSIONS;
  const result = await PermissionsAndroid.requestMultiple([
    ACCESS_FINE_LOCATION,
    ACCESS_COARSE_LOCATION,
  ]);
  return Object.values(result).includes(PermissionsAndroid.RESULTS.GRANTED);
}

/** Foreground GPS preview. Positions stay on the device. */
export function useDeviceLocation() {
  const watchId = useRef<number | null>(null);
  const mounted = useRef(true);
  const [active, setActive] = useState(false);
  const [position, setPosition] = useState<DevicePosition | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null) {
      Geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    if (!(await hasPermission())) {
      toast('Location permission denied. Allow it in the phone settings.');
      return;
    }
    if (!mounted.current || watchId.current !== null) {
      return;
    }
    setActive(true);
    watchId.current = Geolocation.watchPosition(
      ({coords}) =>
        setPosition({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          at: new Date(),
        }),
      () => {
        toast('Unable to get GPS location. Check that location is on.');
        stop();
      },
      {enableHighAccuracy: true, maximumAge: 5000, timeout: 15000},
    );
  }, [stop]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, [stop]);

  return {active, position, start, stop};
}
