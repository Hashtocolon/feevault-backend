import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {tones} from '../theme';
import type {Tone} from '../theme';

type PillProps = {label: string; tone?: Tone};

export function Pill({label, tone = 'neutral'}: PillProps) {
  const {bg, text} = tones[tone];
  return (
    <View style={[styles.pill, {backgroundColor: bg}]}>
      <Text style={[styles.label, {color: text}]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  label: {fontSize: 11, fontWeight: '800'},
});
