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

export function IncidentAccidentScreen() {
  const {busy, send} = useSos('ACCIDENT');
  const submit = () =>
    send(
      () =>
        describe([
          ['Severity', 'accident_severity'],
          ['Injuries', 'accident_injuries'],
          ['Police reference', 'police_incident_reference'],
          ['Notes', 'accident_notes'],
        ]),
      'accident_evidence',
    );
  return (
    <Screen>
      <Title>Report an accident</Title>
      <SelectField
        name="accident_severity"
        label="Severity *"
        options={['Minor', 'Major', 'Critical / injury']}
      />
      <SelectField
        name="accident_injuries"
        label="Injuries reported?"
        options={['No', 'Yes', 'Unknown']}
      />
      <TextField
        name="police_incident_reference"
        label="Police / emergency reference"
      />
      <FileField name="accident_evidence" label="Photos / notes" multiple />
      <TextField
        name="accident_notes"
        placeholder="Describe what happened"
        multiline
      />
      <Button
        label="Send accident SOS"
        variant="danger"
        busy={busy}
        onPress={submit}
      />
    </Screen>
  );
}
