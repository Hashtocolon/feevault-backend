import React, {useState} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useField} from '../../state/formStore';
import {colors} from '../../theme';
import {Icon} from '../Icon';
import {FieldShell, fieldStyles} from './FieldShell';

/** A plain string is both the label and the stored value. */
export type SelectOption = string | {label: string; value: string};

type SelectFieldProps = {
  name: string;
  label?: string;
  options: readonly SelectOption[];
};

const toOption = (option: SelectOption) =>
  typeof option === 'string' ? {label: option, value: option} : option;

export function SelectField({name, label, options: raw}: SelectFieldProps) {
  const options = raw.map(toOption);
  // A single option is preselected; otherwise the driver must choose.
  const [value, setValue] = useField(
    name,
    options.length === 1 ? options[0].value : '',
  );
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const shown = options.find(option => option.value === value)?.label;

  return (
    <FieldShell label={label}>
      <Pressable
        accessibilityLabel={`${label ?? 'Select'}: ${shown || 'not selected'}`}
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={[fieldStyles.control, styles.control]}>
        <Text
          style={[
            styles.text,
            value ? fieldStyles.value : fieldStyles.placeholder,
          ]}>
          {shown || 'Select'}
        </Text>
        <Icon color={colors.inputMuted} name="chevronDown" size={18} />
      </Pressable>
      <Modal
        animationType="fade"
        onRequestClose={close}
        transparent
        visible={open}>
        <View style={styles.backdrop}>
          <Pressable
            accessibilityLabel="Close"
            onPress={close}
            style={StyleSheet.absoluteFill}
          />
          <ScrollView style={styles.sheet}>
            {options.map(option => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{selected: option.value === value}}
                key={option.value}
                onPress={() => {
                  setValue(option.value);
                  close();
                }}
                style={styles.option}>
                <Text
                  style={[
                    styles.optionText,
                    option.value === value && styles.selected,
                  ]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  control: {alignItems: 'center', flexDirection: 'row'},
  text: {flex: 1},
  backdrop: {
    backgroundColor: 'rgba(9,26,33,0.5)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    flexGrow: 0,
    maxHeight: '70%',
  },
  option: {
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  optionText: {color: colors.text, fontSize: 15},
  selected: {color: colors.accent, fontWeight: '800'},
});
