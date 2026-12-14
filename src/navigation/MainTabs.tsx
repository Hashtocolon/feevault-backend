import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import React from 'react';
import type {ColorValue} from 'react-native';
import {AppHeader, Icon} from '../components';
import type {IconName} from '../components';
import {colors} from '../theme';
import {tabIds} from './routes';
import type {TabId} from './routes';
import {tabScreens} from './screens';

const Tab = createBottomTabNavigator();

const tabs: Record<TabId, {label: string; icon: IconName}> = {
  home: {label: 'Home', icon: 'home'},
  offer: {label: 'Offers', icon: 'box'},
  trip: {label: 'Trip', icon: 'route'},
  earnings: {label: 'Earnings', icon: 'rupee'},
  settings: {label: 'Account', icon: 'user'},
};

const renderHeader = () => <AppHeader showActions />;

const iconRenderers = Object.fromEntries(
  tabIds.map(id => [
    id,
    ({color}: {color: ColorValue}) => (
      <Icon color={color} name={tabs[id].icon} size={24} />
    ),
  ]),
);

export function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        header: renderHeader,
        tabBarActiveTintColor: colors.accent,
        // Large system fonts would push the labels out of the bar.
        tabBarAllowFontScaling: false,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: colors.muted,
      }}>
      {tabIds.map(id => (
        <Tab.Screen
          component={tabScreens[id]}
          key={id}
          name={id}
          options={{title: tabs[id].label, tabBarIcon: iconRenderers[id]}}
        />
      ))}
    </Tab.Navigator>
  );
}
