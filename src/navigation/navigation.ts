import {
  CommonActions,
  StackActions,
  createNavigationContainerRef,
} from '@react-navigation/native';
import {clearSession} from '../api/session';
import {clearForm} from '../state/formStore';
import {tabIds} from './routes';
import type {OnboardingId, ScreenId} from './routes';

export const navigationRef = createNavigationContainerRef();

/** Opens any screen. Tab screens return to the main tabs. */
export function go(id: ScreenId) {
  if (!navigationRef.isReady()) {
    return;
  }
  const isTab = (tabIds as readonly string[]).includes(id);
  navigationRef.dispatch(
    isTab
      ? StackActions.popTo('main', {screen: id})
      : CommonActions.navigate(id),
  );
}

/** Leaves the intro for login. */
export function openLogin() {
  navigationRef.dispatch(StackActions.replace('login'));
}

/** Returns from the OTP screen to change the number. */
export function backToLogin() {
  navigationRef.dispatch(StackActions.popTo('login'));
}

/** Starts registration after the OTP, so Back cannot return to it. */
export function startRegistration(id: OnboardingId = 'role') {
  navigationRef.dispatch(CommonActions.reset({index: 0, routes: [{name: id}]}));
}

/** Enters the signed-in app, so Back cannot return to onboarding. */
export function enterApp() {
  navigationRef.dispatch(
    CommonActions.reset({index: 0, routes: [{name: 'main'}]}),
  );
}

export function signOut() {
  clearForm();
  clearSession();
  navigationRef.dispatch(
    CommonActions.reset({index: 0, routes: [{name: 'splash'}]}),
  );
}
