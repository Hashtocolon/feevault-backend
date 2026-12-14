import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../theme';
import type {Tone} from '../theme';
import {Icon} from './Icon';
import type {IconName} from './Icon';
import {Pill} from './Pill';
import {Muted, Strong} from './Typography';

type ListItemProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  status?: string;
  tone?: Tone;
};

export function ListItem({title, subtitle, icon, status, tone}: ListItemProps) {
  return (
    <View style={styles.item}>
      {icon ? (
        <View style={styles.iconBox}>
          <Icon name={icon} size={18} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Strong>{title}</Strong>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {status ? <Pill label={status} tone={tone} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 9,
  },
  iconBox: {
    alignItems: 'center',
    backgroundColor: colors.surfaceRaised,
    borderRadius: 9,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  text: {flex: 1},
});
