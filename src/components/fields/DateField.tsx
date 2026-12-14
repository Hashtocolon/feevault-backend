import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import React from 'react';
import {Platform, Pressable, Text} from 'react-native';
import {useField} from '../../state/formStore';
import {FieldShell, fieldStyles} from './FieldShell';

type DateFieldProps = {name: string; label?: string; withTime?: boolean};

const pad = (n: number) => String(n).padStart(2, '0');

function format(date: Date, withTime?: boolean) {
  const day = [date.getDate(), date.getMonth() + 1, date.getFullYear()]
    .map(pad)
    .join('/');
  return withTime
    ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    : day;
}

export function DateField({name, label, withTime}: DateFieldProps) {
  const [value, setValue] = useField<Date | null>(name, null);
  const placeholder = withTime ? 'Date & time' : 'DD/MM/YYYY';

  const openTime = (day: Date) =>
    DateTimePickerAndroid.open({
      value: day,
      mode: 'time',
      is24Hour: true,
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          setValue(date);
        }
      },
    });

  const openDate = () =>
    DateTimePickerAndroid.open({
      value: value ?? new Date(),
      mode: 'date',
      onChange: (event, day) => {
        if (event.type !== 'set' || !day) {
          return;
        }
        if (withTime) {
          openTime(day);
        } else {
          setValue(day);
        }
      },
    });

  return (
    <FieldShell label={label}>
      {Platform.OS === 'ios' ? (
        <DateTimePicker
          display="compact"
          mode={withTime ? 'datetime' : 'date'}
          onChange={(_, date) => date && setValue(date)}
          themeVariant="dark"
          value={value ?? new Date()}
        />
      ) : (
        <Pressable
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={openDate}
          style={fieldStyles.control}>
          <Text style={value ? fieldStyles.value : fieldStyles.placeholder}>
            {value ? format(value, withTime) : placeholder}
          </Text>
        </Pressable>
      )}
    </FieldShell>
  );
}
