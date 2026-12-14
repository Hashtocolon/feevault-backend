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
import {check, field, useSubmit} from '../../api';
import {go} from '../../navigation/navigation';

/** First half of personal KYC; the licence screen sends both together. */
export function ProfileScreen() {
  const {run} = useSubmit();

  const next = () =>
    run(async () => {
      check(field.text('fullName'), 'Enter your full legal name');
      check(field.date('dateOfBirth'), 'Choose your date of birth');
      check(
        /^[A-Z]{5}\d{4}[A-Z]$/.test(field.text('panNumber').toUpperCase()),
        'Enter a valid 10-character PAN, for example ABCDE1234F',
      );
      check(
        /^\d{12}$/.test(field.text('aadhaarNumber')),
        'Enter your 12-digit Aadhaar number',
      );
      check(
        field.file('aadhaarFrontPhoto'),
        'Add a photo of your Aadhaar front',
      );
      go('licence');
    });

  return (
    <Screen>
      <Title>Your personal details</Title>
      <Subtitle>
        Enter details exactly as shown on your PAN and Aadhaar cards.
      </Subtitle>
      <TextField
        name="fullName"
        label="Full legal name *"
        placeholder="As per PAN / driving licence"
      />
      <DateField name="dateOfBirth" label="Date of birth *" />
      <TextField
        name="panNumber"
        label="PAN number *"
        placeholder="ABCDE1234F"
        maxLength={10}
      />
      <TextField
        name="aadhaarNumber"
        label="Aadhaar number *"
        placeholder="12-digit Aadhaar number"
        keyboardType="number-pad"
        maxLength={12}
      />
      <FileField
        name="aadhaarFrontPhoto"
        label="Aadhaar card front photo *"
        imagesOnly
      />
      <Button label="Continue" next onPress={next} />
    </Screen>
  );
}
