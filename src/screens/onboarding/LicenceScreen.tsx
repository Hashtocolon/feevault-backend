import React from 'react';
import {
  Button,
  DateField,
  FileField,
  Screen,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {check, field, goToStep, onboarding, useSubmit} from '../../api';

export function LicenceScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      check(field.text('dlNumber'), 'Enter your driving licence number');
      check(field.date('dlExpiryDate'), 'Choose the licence expiry date');
      check(field.file('dlFrontPhoto'), 'Add a photo of the licence front');
      check(field.file('dlBackPhoto'), 'Add a photo of the licence back');
      const {data} = await onboarding.personalKyc({
        fullName: field.text('fullName'),
        dateOfBirth: field.date('dateOfBirth'),
        panNumber: field.text('panNumber').toUpperCase(),
        aadhaarNumber: field.text('aadhaarNumber'),
        aadhaarFrontPhoto: field.file('aadhaarFrontPhoto'),
        dlNumber: field.text('dlNumber').toUpperCase().replace(/[\s-]/g, ''),
        dlExpiryDate: field.date('dlExpiryDate'),
        dlFrontPhoto: field.file('dlFrontPhoto'),
        dlBackPhoto: field.file('dlBackPhoto'),
      });
      goToStep(data?.nextStep, 'vehicle');
    });

  return (
    <Screen>
      <Title>Driving licence</Title>
      <Subtitle>
        Add your commercial driving licence and clear photos of both sides.
      </Subtitle>
      <TextField
        name="dlNumber"
        label="Driving licence number *"
        placeholder="KA0120180012345"
      />
      <DateField name="dlExpiryDate" label="Expiry date *" />
      <FileField name="dlFrontPhoto" label="Licence front photo *" imagesOnly />
      <FileField name="dlBackPhoto" label="Licence back photo *" imagesOnly />
      <Button busy={busy} label="Submit KYC" next onPress={submit} />
    </Screen>
  );
}
