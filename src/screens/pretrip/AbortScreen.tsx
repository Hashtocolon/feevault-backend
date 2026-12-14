import React from 'react';
import {
  Button,
  FileField,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {activeTripId, check, field, trips, useSubmit} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

const faults = [
  {label: 'Compressor tripped / engine stalled', value: 'COMPRESSOR_TRIPPED'},
  {label: 'Refrigerant gas leak', value: 'REFRIGERANT_GAS_LEAK'},
  {label: 'Target not reached in 60 min', value: 'TEMPERATURE_TIMEOUT'},
  {label: 'Display sensor error', value: 'SENSOR_DEFECTIVE'},
  {label: 'Door seal leakage', value: 'DOOR_SEAL_LEAKAGE'},
  {label: 'Other reefer fault', value: 'OTHER_REEFER_FAULT'},
];

export function AbortScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const temperature = field.number('currentTempCelsius');
      check(field.text('faultCode'), 'Choose the failure type');
      check(temperature !== undefined, 'Enter the current temperature');
      check(field.text('faultDescription'), 'Describe what went wrong');
      check(
        field.file('reeferPanelPhoto'),
        'Add a photo of the reefer panel showing the fault',
      );
      const {message} = await trips.precoolingAbort(activeTripId(), {
        faultCode: field.text('faultCode'),
        currentTempCelsius: temperature,
        faultDescription: field.text('faultDescription'),
        reeferPanelPhoto: field.file('reeferPanelPhoto'),
      });
      toast(message || 'Ops has been alerted');
      go('home');
    });

  return (
    <Screen>
      <Title>Abort loading safely</Title>
      <Subtitle>
        Record why pre-cooling failed. Operations is alerted to send a
        replacement vehicle.
      </Subtitle>
      <SelectField name="faultCode" label="Failure type *" options={faults} />
      <TextField
        name="currentTempCelsius"
        label="Current temperature °C *"
        signed
      />
      <TextField name="faultDescription" label="What happened? *" multiline />
      <FileField
        name="reeferPanelPhoto"
        label="Reefer panel photo with alarm code *"
        imagesOnly
      />
      <Button
        busy={busy}
        label="Submit abort & alert Ops"
        variant="danger"
        onPress={submit}
      />
    </Screen>
  );
}
