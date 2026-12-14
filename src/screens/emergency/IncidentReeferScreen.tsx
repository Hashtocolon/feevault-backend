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

export function IncidentReeferScreen() {
  const {busy, send} = useSos('REEFER_FAILURE');
  const submit = () =>
    send(
      () =>
        describe([
          ['Failure', 'reefer_incident_type'],
          ['Temperature °C', 'incident_temperature'],
          ['Notes', 'incident_location_notes'],
        ]),
      'reefer_incident_evidence',
    );
  return (
    <Screen>
      <Title>Cooling system failure</Title>
      <TextField
        name="incident_temperature"
        label="Current temperature °C *"
        signed
      />
      <SelectField
        name="reefer_incident_type"
        label="Failure type *"
        options={[
          'Compressor',
          'Genset / fuel',
          'Power / battery',
          'Sensor disconnected',
          'Other',
        ]}
      />
      <FileField
        name="reefer_incident_evidence"
        label="Fault photo / video *"
        multiple
      />
      <TextField
        name="incident_location_notes"
        label="Safe location / notes"
        multiline
      />
      <Button
        label="Send reefer SOS"
        variant="danger"
        busy={busy}
        onPress={submit}
      />
    </Screen>
  );
}
