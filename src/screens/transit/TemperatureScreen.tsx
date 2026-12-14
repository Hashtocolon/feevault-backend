import React from 'react';
import {
  Button,
  CheckField,
  DateField,
  FileField,
  Grid,
  Notice,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  currentPosition,
  field,
  trips,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';

const offlineReasons = [
  {label: 'No mobile signal', value: 'NO_MOBILE_SIGNAL'},
  {label: 'Sensor battery dead', value: 'DEVICE_BATTERY_DEAD'},
  {label: 'Sensor error', value: 'SENSOR_ERROR'},
  {label: 'Sensor disconnected', value: 'DEVICE_DISCONNECTED'},
  {label: 'Other', value: 'OTHER'},
];

export function TemperatureScreen() {
  const {busy, run} = useSubmit();
  const [iotOffline] = useField('isIotOffline', true);

  const submit = () =>
    run(async () => {
      const temperature = field.number('manualTempCelsius');
      check(temperature !== undefined, 'Enter the temperature');
      check(field.iso('readingTimestamp'), 'Choose when you took the reading');
      check(
        !iotOffline || field.text('iotOfflineReasonCode'),
        'Choose why the IoT sensor is offline',
      );
      check(field.file('thermometerPhoto'), 'Add a photo of the thermometer');
      const outOfRange = field.bool('isTempOutOfRange');
      const position = await currentPosition();
      check(
        !outOfRange || position,
        'Turn on location so Ops can reach you for an out-of-range reading.',
      );
      const {message} = await trips.manualTemperature(activeTripId(), {
        compartmentNumber: field.number('temperatureCompartment') ?? 1,
        manualTempCelsius: temperature,
        readingTimestamp: field.iso('readingTimestamp'),
        isIotOffline: iotOffline,
        iotOfflineReasonCode: iotOffline
          ? field.text('iotOfflineReasonCode')
          : undefined,
        thermometerPhoto: field.file('thermometerPhoto'),
        isTempOutOfRange: outOfRange,
        currentLatitude: position?.latitude,
        currentLongitude: position?.longitude,
      });
      toast(message || 'Temperature reading saved');
      go('trip');
    });

  return (
    <Screen>
      <Title>Temperature log</Title>
      <Subtitle>
        If the IoT sensor fails, record a manual reading every 2 hours.
      </Subtitle>
      <Grid>
        <TextField
          name="temperatureCompartment"
          label="Compartment no. *"
          initial="1"
          keyboardType="number-pad"
          maxLength={1}
        />
        <TextField name="manualTempCelsius" label="Temperature °C *" signed />
      </Grid>
      <DateField name="readingTimestamp" label="Recorded at *" withTime />
      <CheckField
        initial
        name="isIotOffline"
        label="The IoT sensor is offline"
      />
      {iotOffline ? (
        <SelectField
          name="iotOfflineReasonCode"
          label="Why is it offline? *"
          options={offlineReasons}
        />
      ) : null}
      <FileField
        name="thermometerPhoto"
        label="Thermometer photo *"
        imagesOnly
      />
      <CheckField
        name="isTempOutOfRange"
        label="This reading is outside the allowed range"
      />
      <Notice tone="warn">
        A manual reading is kept separate from IoT readings.
      </Notice>
      <Button busy={busy} label="Save temperature reading" onPress={submit} />
    </Screen>
  );
}
