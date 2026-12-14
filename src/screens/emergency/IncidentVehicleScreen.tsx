import React from 'react';
import {
  Button,
  FileField,
  Screen,
  SelectField,
  TextField,
  Title,
} from '../../components';
import {describe, useSos} from './useSos';

export function IncidentVehicleScreen() {
  const {busy, send} = useSos('VEHICLE_BREAKDOWN');
  const submit = () =>
    send(
      () =>
        describe([
          ['Breakdown', 'breakdown_type'],
          ['Safe to move', 'vehicle_movable'],
          ['Notes', 'breakdown_notes'],
        ]),
      'breakdown_evidence',
    );
  return (
    <Screen>
      <Title>Vehicle breakdown</Title>
      <SelectField
        name="breakdown_type"
        label="Breakdown type *"
        options={[
          'Tyre',
          'Engine',
          'Transmission',
          'Battery / electrical',
          'Other',
        ]}
      />
      <SelectField
        name="vehicle_movable"
        label="Vehicle safe to move?"
        options={['No', 'Yes, limited movement']}
      />
      <FileField name="breakdown_evidence" label="Photo evidence" multiple />
      <TextField name="breakdown_notes" label="Notes" multiline />
      <Button
        label="Request roadside / rescue support"
        variant="danger"
        busy={busy}
        onPress={submit}
      />
    </Screen>
  );
}
