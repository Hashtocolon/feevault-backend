import React from 'react';
import {
  Button,
  CheckField,
  DateField,
  FieldShell,
  FileField,
  Grid,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {check, field, goToStep, onboarding, useSubmit} from '../../api';

const methods = [
  {
    label: 'Police verification certificate',
    value: 'POLICE_VERIFICATION_CERTIFICATE',
  },
  {label: 'Background agency report', value: 'BACKGROUND_AGENCY'},
];

export function BackgroundScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      check(field.text('verificationMethod'), 'Choose the verification type');
      check(field.text('certificateNumber'), 'Enter the certificate number');
      check(field.date('pvcIssueDate'), 'Choose the issue date');
      check(field.date('pvcExpiryDate'), 'Choose the expiry date');
      check(field.file('documentFile'), 'Add the certificate document');
      check(
        field.bool('backgroundConsent'),
        'Tick the consent box to continue',
      );
      const {data} = await onboarding.backgroundCheck({
        verificationMethod: field.text('verificationMethod'),
        certificateNumber: field.text('certificateNumber'),
        pvcIssueDate: field.date('pvcIssueDate'),
        pvcExpiryDate: field.date('pvcExpiryDate'),
        documentFile: field.file('documentFile'),
      });
      goToStep(data?.nextStep, 'review');
    });

  return (
    <Screen>
      <Title>Background verification</Title>
      <Subtitle>
        Upload your police verification certificate or background report.
      </Subtitle>
      <SelectField
        name="verificationMethod"
        label="Verification type *"
        options={methods}
      />
      <TextField
        name="certificateNumber"
        label="Certificate / reference number *"
        placeholder="PCC-BLR-2026-90412"
      />
      <Grid>
        <DateField name="pvcIssueDate" label="Issue date *" />
        <DateField name="pvcExpiryDate" label="Expiry date *" />
      </Grid>
      <FileField name="documentFile" label="Certificate document *" />
      <FieldShell label="Consent *">
        <CheckField
          name="backgroundConsent"
          label="I confirm the documents are genuine and consent to verification."
        />
      </FieldShell>
      <Button busy={busy} label="Submit for review" next onPress={submit} />
    </Screen>
  );
}
