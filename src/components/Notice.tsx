import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors} from '../theme';

const noticeTones = {
  warn: {bg: colors.surface, text: '#ffe08a'},
  bad: {bg: '#6b2f35', text: '#ffdada'},
  ok: {bg: '#0b6b4c', text: '#d3f8e6'},
} as const;

type NoticeProps = PropsWithChildren<{tone?: keyof typeof noticeTones}>;

export function Notice({children, tone}: NoticeProps) {
  return (
    <View style={[styles.box, tone && {backgroundColor: noticeTones[tone].bg}]}>
      <Text style={[styles.text, tone && {color: noticeTones[tone].text}]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginVertical: 8,
    padding: 11,
  },
  text: {color: colors.muted, fontSize: 12, lineHeight: 18},
});
