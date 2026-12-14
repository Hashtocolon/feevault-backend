import React from 'react';
import {Platform, StyleSheet, TextInput} from 'react-native';
import type {KeyboardTypeOptions} from 'react-native';
import {useField} from '../../state/formStore';
import {colors} from '../../theme';
import {FieldShell, fieldStyles} from './FieldShell';

// Keypads that can type a minus sign, for temperatures.
const signedKeyboard = Platform.select<KeyboardTypeOptions>({
  ios: 'numbers-and-punctuation',
  default: 'numeric',
});

type TextFieldProps = {
  name: string;
  label?: string;
  hint?: string;
  placeholder?: string;
  initial?: string;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  multiline?: boolean;
  secure?: boolean;
  /** Number that may be negative. */
  signed?: boolean;
};

export function TextField({
  name,
  label,
  hint,
  initial = '',
  secure,
  signed,
  ...input
}: TextFieldProps) {
  const [value, setValue] = useField(name, initial);
  return (
    <FieldShell label={label} hint={hint}>
      <TextInput
        {...input}
        accessibilityLabel={label ?? input.placeholder}
        autoCorrect={false}
        keyboardType={signed ? signedKeyboard : input.keyboardType}
        onChangeText={setValue}
        placeholderTextColor={colors.inputMuted}
        selectionColor={colors.accent}
        secureTextEntry={secure}
        style={[
          fieldStyles.control,
          fieldStyles.value,
          input.multiline && styles.multiline,
        ]}
        value={value}
      />
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  multiline: {minHeight: 80, textAlignVertical: 'top'},
});
