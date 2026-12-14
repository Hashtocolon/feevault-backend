import React from 'react';
import {
  Button,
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
  field,
  goToStep,
  trips,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {useField} from '../../state/formStore';

const sources = [
  {label: 'IoT sensor', value: 'IOT'},
  {label: 'Manual calibrated gauge', value: 'MANUAL'},
];

export function PrecoolScreen() {
  const {busy, run} = useSubmit();
  const [source] = useField('precoolSource', '');
  const manual = source === 'MANUAL';

  const submit = () =>
    run(async () => {
      const chamber = field.number('chamberTemperatureCelsius');
      const target = field.number('targetSetpointCelsius');
      const minutes = field.number('preCoolingDurationMinutes');
      check(chamber !== undefined, 'Enter the current chamber temperature');
      check(target !== undefined, 'Enter the target setpoint');
      check(minutes !== undefined, 'Enter how long pre-cooling took');
      check(source, 'Choose the reading source');
      check(
        field.iso('timeTargetReached'),
        'Choose when the target was reached',
      );
      check(
        !manual || field.file('manualThermometerPhoto'),
        'Add a photo of the thermometer reading',
      );
      const {data} = await trips.precoolingStatus(activeTripId(), {
        chamberTemperatureCelsius: chamber,
        targetSetpointCelsius: target,
        preCoolingDurationMinutes: Math.round(minutes),
        isReadingSourceIot: !manual,
        iotBatteryLevelPercent: manual
          ? undefined
          : field.number('iotBatteryLevelPercent'),
        timeTargetReached: field.iso('timeTargetReached'),
        manualThermometerPhoto: manual
          ? field.file('manualThermometerPhoto')
          : undefined,
      });
      goToStep(data?.nextStep, 'compartment');
    });

  return (
    <Screen>
      <Title>Pre-cooling check</Title>
      <Subtitle>
        Cool the chamber to this job's setpoint before loading.
      </Subtitle>
      <Grid>
        <TextField
          name="chamberTemperatureCelsius"
          label="Current reading °C *"
          signed
        />
        <TextField
          name="targetSetpointCelsius"
          label="Target setpoint °C *"
          signed
        />
      </Grid>
      <Grid>
        <SelectField
          name="precoolSource"
          label="Reading source *"
          options={sources}
        />
        <TextField
          name="preCoolingDurationMinutes"
          label="Pull-down time (min) *"
          keyboardType="number-pad"
        />
      </Grid>
      <DateField
        name="timeTargetReached"
        label="Target reached at *"
        withTime
      />
      {manual ? (
        <FileField
          name="manualThermometerPhoto"
          label="Thermometer photo *"
          imagesOnly
        />
      ) : (
        <TextField
          name="iotBatteryLevelPercent"
          label="IoT battery % (optional)"
          keyboardType="number-pad"
          maxLength={3}
        />
      )}
      <Notice tone="warn">
        If the target is not reached or the reefer fails, abort loading. You are
        not penalised for a genuine equipment failure.
      </Notice>
      <Grid>
        <Button
          label="Abort loading"
          variant="danger"
          onPress={() => go('abort')}
        />
        <Button busy={busy} label="Target reached" next onPress={submit} />
      </Grid>
    </Screen>
  );
}
