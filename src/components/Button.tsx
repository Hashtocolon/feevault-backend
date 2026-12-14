import React from 'react';
import {ActivityIndicator, Pressable, StyleSheet, Text} from 'react-native';
import {colors} from '../theme';
import {Icon} from './Icon';
import type {IconName} from './Icon';

const variants = {
  primary: {
    bg: colors.accent,
    text: colors.onAccent,
    border: colors.accent,
  },
  soft: {
    bg: colors.line,
    text: colors.text,
    border: colors.line,
  },
  outline: {bg: 'transparent', text: colors.text, border: colors.muted},
  danger: {bg: colors.red, text: colors.white, border: colors.red},
} as const;

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: keyof typeof variants;
  small?: boolean;
  icon?: IconName;
  /** Puts the icon above the label, for half-width buttons. */
  stacked?: boolean;
  /** Shows an arrow after the label. */
  next?: boolean;
  disabled?: boolean;
  /** Shows a spinner and blocks taps while a request runs. */
  busy?: boolean;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  small,
  icon,
  next,
  stacked,
  disabled,
  busy,
}: ButtonProps) {
  const {bg, text, border} = variants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{disabled: disabled || busy, busy}}
      disabled={disabled || busy}
      hitSlop={small ? 6 : 0}
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        small && styles.small,
        stacked && styles.stacked,
        {backgroundColor: bg, borderColor: border},
        (pressed || disabled || busy) && styles.faded,
      ]}>
      {busy ? <ActivityIndicator color={text} size="small" /> : null}
      {icon && !busy ? (
        <Icon color={text} name={icon} size={stacked ? 24 : 18} />
      ) : null}
      <Text style={[styles.label, {color: text}]}>{label}</Text>
      {next ? <Icon color={text} name="arrowRight" size={18} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  small: {marginTop: 0, minHeight: 36},
  stacked: {flexDirection: 'column', flexGrow: 1, gap: 4},
  faded: {opacity: 0.6},
  label: {flexShrink: 1, fontSize: 14, fontWeight: '800', textAlign: 'center'},
});
