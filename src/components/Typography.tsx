import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, Text} from 'react-native';
import {colors, monoFont} from '../theme';

type TextProps = PropsWithChildren<{light?: boolean}>;

/** Small pale label above a value inside a card. */
export function Eyebrow({children}: PropsWithChildren) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Title({children, light}: TextProps) {
  return (
    <Text
      accessibilityRole="header"
      style={[styles.title, light && styles.light]}>
      {children}
    </Text>
  );
}

export function Subtitle({children}: PropsWithChildren) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Heading({children}: PropsWithChildren) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Strong({children}: PropsWithChildren) {
  return <Text style={styles.strong}>{children}</Text>;
}

export function Muted({children, light}: TextProps) {
  return <Text style={[styles.muted, light && styles.soft]}>{children}</Text>;
}

/** Large monospaced figure, such as a temperature, timer or amount. */
export function Figure({children, light}: TextProps) {
  return <Text style={[styles.figure, light && styles.light]}>{children}</Text>;
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.muted,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginVertical: 4,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 12,
  },
  heading: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  strong: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  muted: {
    color: colors.muted,
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 18,
    marginVertical: 2,
  },
  figure: {
    color: colors.accent,
    fontFamily: monoFont,
    fontSize: 24,
    fontWeight: '800',
    marginVertical: 4,
  },
  light: {color: colors.white},
  soft: {color: '#c9d1db'},
});
