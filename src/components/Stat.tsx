import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors, monoFont} from '../theme';

type StatProps = {label: string; value: string; note?: string};

export function Stat({label, value, note}: StatProps) {
  return (
    <View style={styles.stat}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stat: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 12,
    borderWidth: 1,
    flexGrow: 1,
    marginVertical: 4,
    padding: 11,
  },
  label: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  value: {
    color: colors.text,
    fontFamily: monoFont,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 4,
  },
  note: {color: colors.accent, fontSize: 11},
});
