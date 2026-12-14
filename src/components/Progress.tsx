import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../theme';

export function Progress({percent}: {percent: number}) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{min: 0, max: 100, now: percent}}
      style={styles.track}>
      <View style={[styles.bar, {width: `${percent}%`}]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: colors.line,
    borderRadius: 9,
    height: 6,
    marginVertical: 9,
    overflow: 'hidden',
  },
  bar: {backgroundColor: colors.accent, height: '100%'},
});
