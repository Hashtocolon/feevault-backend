import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useField} from '../../state/formStore';
import {colors} from '../../theme';
import {Icon} from '../Icon';

type ChoiceProps = {
  label: string;
  checked: boolean;
  onPress: () => void;
  radio?: boolean;
};

function Choice({label, checked, onPress, radio}: ChoiceProps) {
  return (
    <Pressable
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={{checked}}
      onPress={onPress}
      style={styles.choice}>
      <View
        style={[
          styles.box,
          radio && styles.round,
          checked && styles.boxChecked,
        ]}>
        {checked ? (
          <Icon color={colors.onAccent} name="check" size={16} />
        ) : null}
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

type CheckFieldProps = {name: string; label: string; initial?: boolean};

export function CheckField({name, label, initial = false}: CheckFieldProps) {
  const [checked, setChecked] = useField(name, initial);
  return (
    <Choice
      checked={checked}
      label={label}
      onPress={() => setChecked(!checked)}
    />
  );
}

type RadioFieldProps = {name: string; label: string; value: string};

export function RadioField({name, label, value}: RadioFieldProps) {
  const [selected, setSelected] = useField(name, '');
  return (
    <Choice
      checked={selected === value}
      label={label}
      onPress={() => setSelected(value)}
      radio
    />
  );
}

const styles = StyleSheet.create({
  choice: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    minHeight: 44,
    paddingVertical: 4,
  },
  box: {
    alignItems: 'center',
    borderColor: colors.accent,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  round: {borderRadius: 11},
  boxChecked: {backgroundColor: colors.accent},
  label: {color: colors.text, flex: 1, fontSize: 13, lineHeight: 18},
});
