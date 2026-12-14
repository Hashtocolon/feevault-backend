import React from 'react';
import {
  Button,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {describe, useSos} from './useSos';

export function IncidentTheftScreen() {
  const {busy, send} = useSos('THEFT_HIJACK', true);
  const submit = () =>
    send(() =>
      describe([
        ['Incident', 'security_incident_type'],
        ['Safe callback', 'safe_callback_number'],
      ]),
    );
  return (
    <Screen>
      <Title>Silent security alert</Title>
      <Subtitle>
        Use only if safe. This action should silently alert the designated
        response desk without visible confirmation that could increase risk.
      </Subtitle>
      <SelectField
        name="security_incident_type"
        label="Incident type *"
        options={['Theft', 'Hijack', 'Threat / coercion', 'Cargo tampering']}
      />
      <TextField
        name="safe_callback_number"
        label="Safe callback number (optional)"
      />
      <Button
        label="Send silent alert"
        variant="danger"
        busy={busy}
        onPress={submit}
      />
    </Screen>
  );
}
