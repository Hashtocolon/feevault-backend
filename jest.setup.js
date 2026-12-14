/* eslint-env jest */
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  isErrorWithCode: () => false,
  errorCodes: {},
}));
jest.mock('@react-native-community/geolocation', () => ({
  watchPosition: jest.fn(),
  getCurrentPosition: jest.fn(),
  clearWatch: jest.fn(),
}));
jest.mock('react-native-webview', () => ({WebView: 'WebView'}));
jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: 'DateTimePicker',
  DateTimePickerAndroid: {open: jest.fn()},
}));

// Screens render outside a navigator in tests, so run focus effects on mount.
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  const {useEffect} = jest.requireActual('react');
  return {...actual, useFocusEffect: effect => useEffect(effect, [effect])};
});

// No backend in tests: requests stay pending, so screens show their loading state.
global.fetch = jest.fn(() => new Promise(() => {}));
