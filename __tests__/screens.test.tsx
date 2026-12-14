/**
 * @format
 */

import {afterEach, describe, expect, it, jest} from '@jest/globals';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import renderer, {act} from 'react-test-renderer';
import {
  appScreens,
  onboardingScreens,
  tabScreens,
} from '../src/navigation/screens';

jest.useFakeTimers();

const screens = {...onboardingScreens, ...appScreens, ...tabScreens};
const metrics = {
  frame: {x: 0, y: 0, width: 390, height: 800},
  insets: {top: 0, left: 0, right: 0, bottom: 0},
};

describe('every screen renders', () => {
  let tree: renderer.ReactTestRenderer | undefined;

  afterEach(() => {
    act(() => tree?.unmount());
  });

  it.each(Object.entries(screens))('%s', (_, Component) => {
    act(() => {
      tree = renderer.create(
        <SafeAreaProvider initialMetrics={metrics}>
          <Component />
        </SafeAreaProvider>,
      );
    });
    expect(tree?.toJSON()).not.toBeNull();
  });
});
