import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {useField} from '../../state/formStore';
import {colors} from '../../theme';
import {Icon} from '../Icon';
import {FieldShell} from './FieldShell';

type StarFieldProps = {name: string; label: string};

/** 1 to 5 stars; 0 means not rated yet. */
export function StarField({name, label}: StarFieldProps) {
  const [value, setValue] = useField(name, 0);
  return (
    <FieldShell label={label}>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {[1, 2, 3, 4, 5].map(star => (
          <Pressable
            accessibilityLabel={`${star} of 5`}
            accessibilityRole="radio"
            accessibilityState={{checked: value === star}}
            hitSlop={4}
            key={star}
            onPress={() => setValue(star)}>
            <Icon
              color={star <= value ? colors.accent : colors.line}
              name="star"
              size={32}
            />
          </Pressable>
        ))}
      </View>
    </FieldShell>
  );
}

const styles = StyleSheet.create({row: {flexDirection: 'row', gap: 10}});
