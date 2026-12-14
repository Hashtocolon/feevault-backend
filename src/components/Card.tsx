import React from 'react';
import type {PropsWithChildren} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {colors} from '../theme';

type CardProps = PropsWithChildren<{
  onPress?: () => void;
  selected?: boolean;
}>;

export function Card({children, onPress, selected}: CardProps) {
  const style = [styles.card, selected && styles.selected];
  if (!onPress) {
    return <View style={style}>{children}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      onPress={onPress}
      style={style}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 15,
    borderWidth: 1,
    marginVertical: 6,
    padding: 14,
  },
  selected: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.accent,
  },
});
