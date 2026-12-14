import React from 'react';
import {Button, Screen, SelectField, TextField, Title} from '../../components';
import {describe, useSos} from './useSos';

export function IncidentMedicalScreen() {
  const {busy, send} = useSos('MEDICAL_EMERGENCY');
  const submit = () =>
    send(() =>
      describe([
        ['Emergency', 'medical_emergency_type'],
        ['Assistance', 'medical_assistance'],
        ['Notes', 'medical_notes'],
      ]),
    );
  return (
    <Screen>
      <Title>Medical assistance</Title>
      <SelectField
        name="medical_emergency_type"
        label="Emergency type *"
        options={['Driver illness', 'Injury', 'Other person injured', 'Other']}
      />
      <SelectField
        name="medical_assistance"
        label="Immediate assistance required"
        options={['Ambulance', 'Nearest hospital', 'First aid guidance']}
      />
      <TextField name="medical_notes" label="Notes" multiline />
      <Button
        label="Request medical assistance"
        variant="danger"
        busy={busy}
        onPress={submit}
      />
    </Screen>
  );
}
