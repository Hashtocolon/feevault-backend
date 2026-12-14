import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, View} from 'react-native';
import type {ViewStyle} from 'react-native';
import {brand} from '../theme';

// Supported by the New Architecture in 0.76 but missing from its types.
// Where it is unsupported, the solid backgroundColor shows instead.
const gradient = {
  experimental_backgroundImage: 'linear-gradient(135deg, #1a1f27, #2a3340)',
} as ViewStyle;

export function Hero({children}: PropsWithChildren) {
  return <View style={[styles.hero, gradient]}>{children}</View>;
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: brand.ink,
    borderRadius: 16,
    marginVertical: 8,
    overflow: 'hidden',
    padding: 17,
  },
});
