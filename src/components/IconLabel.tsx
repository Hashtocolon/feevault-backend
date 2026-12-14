import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../theme';
import {Icon} from './Icon';
import type {IconName} from './Icon';

type IconLabelProps = PropsWithChildren<{icon: IconName}>;

/** Text with an icon in front. */
export function IconLabel({icon, children}: IconLabelProps) {
  return (
    <View style={styles.row}>
      <Icon color={colors.accent} name={icon} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 8},
});
