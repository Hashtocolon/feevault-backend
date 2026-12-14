import {DarkTheme, NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import type {NativeStackHeaderProps} from '@react-navigation/native-stack';
import React from 'react';
import {AppHeader} from '../components';
import {LaunchScreen} from '../screens/launch/LaunchScreen';
import {colors} from '../theme';
import {MainTabs} from './MainTabs';
import {navigationRef} from './navigation';
import {appTitles, onboardingTitles} from './routes';
import type {AppScreenId, OnboardingId} from './routes';
import {appScreens, onboardingScreens} from './screens';

const Stack = createNativeStackNavigator();

/** Keeps the brand background during transitions and behind the tab bar. */
const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    border: colors.line,
    card: colors.background,
    primary: colors.accent,
    text: colors.text,
  },
};

const onboardingIds = Object.keys(onboardingTitles) as OnboardingId[];
/** Screens that draw their own full-page layout. */
const fullScreenIds: OnboardingId[] = ['splash', 'login', 'otp', 'role'];
const appIds = Object.keys(appTitles) as AppScreenId[];

function renderHeader({navigation, options, back}: NativeStackHeaderProps) {
  return <AppHeader onBack={back && navigation.goBack} title={options.title} />;
}

function renderAppHeader({navigation, options, back}: NativeStackHeaderProps) {
  return (
    <AppHeader
      onBack={back && navigation.goBack}
      showActions
      title={options.title}
    />
  );
}

export function RootNavigator() {
  return (
    <NavigationContainer ref={navigationRef} theme={theme}>
      <Stack.Navigator initialRouteName="launch">
        <Stack.Screen
          component={LaunchScreen}
          name="launch"
          options={{headerShown: false}}
        />
        <Stack.Group screenOptions={{header: renderHeader}}>
          {onboardingIds.map(id => (
            <Stack.Screen
              component={onboardingScreens[id]}
              key={id}
              name={id}
              options={{
                headerShown: !fullScreenIds.includes(id),
                title: onboardingTitles[id],
              }}
            />
          ))}
        </Stack.Group>
        <Stack.Screen
          component={MainTabs}
          name="main"
          options={{headerShown: false}}
        />
        <Stack.Group screenOptions={{header: renderAppHeader}}>
          {appIds.map(id => (
            <Stack.Screen
              component={appScreens[id]}
              key={id}
              name={id}
              options={{title: appTitles[id]}}
            />
          ))}
        </Stack.Group>
      </Stack.Navigator>
    </NavigationContainer>
  );
}
