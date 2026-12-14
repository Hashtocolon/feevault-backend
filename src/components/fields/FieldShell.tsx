import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme';

type FieldShellProps = PropsWithChildren<{label?: string; hint?: string}>;

/** Label, control and hint layout shared by every field. */
export function FieldShell({label, hint, children}: FieldShellProps) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export const fieldStyles = StyleSheet.create({
  control: {
    backgroundColor: colors.input,
    borderColor: colors.line,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  value: {color: colors.inputText, fontSize: 14},
  placeholder: {color: colors.inputMuted, fontSize: 14},
});

const styles = StyleSheet.create({
  field: {marginVertical: 7},
  label: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  hint: {color: colors.muted, fontSize: 11, marginTop: 4},
});
