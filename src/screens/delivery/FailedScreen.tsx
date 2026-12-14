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
import {
  activeTripId,
  check,
  currentPosition,
  delivery,
  field,
  goToStep,
  useSubmit,
} from '../../api';

const reasons = [
  {label: 'Receiver absent', value: 'RECEIVER_ABSENT'},
  {label: 'Dock closed', value: 'DOCK_CLOSED'},
  {label: 'Wrong address', value: 'WRONG_ADDRESS'},
  {label: 'Receiver refuses OTP', value: 'OTP_REFUSED'},
  {label: 'Gate / security refused entry', value: 'ACCESS_DENIED'},
];

export function FailedScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const attempts = field.number('contactAttempts');
      const wait = field.number('waitDurationMinutes');
      check(field.text('failureReason'), 'Choose the failure reason');
      check(field.text('failureRemarks'), 'Describe exactly what happened');
      check(
        attempts !== undefined && attempts >= 1,
        'Call the receiver at least once before submitting',
      );
      check(
        field.iso('lastContactAttemptTimestamp'),
        'Choose the time of your last call',
      );
      check(
        field.file('receiverCallLogScreenshot'),
        'Add the call log screenshot',
      );
      check(wait !== undefined, 'Enter how long you waited');
      check(
        field.file('arrivalEvidencePhoto'),
        'Add a photo of the truck at the gate',
      );
      check(
        field.files('failureEvidencePhotos').length >= 2,
        'Add at least 2 evidence photos',
      );
      check(
        field.bool('opsEscalated'),
        'Call Ops and tick the box before you submit',
      );
      const position = await currentPosition();
      check(position, 'Turn on location to submit a failed delivery.');
      const now = new Date().toISOString();
      const {data} = await delivery.pod(activeTripId(), {
        deliveryOutcome: 'FAILED_DELIVERY',
        failureReason: field.text('failureReason'),
        failureRemarks: field.text('failureRemarks'),
        contactAttempts: Math.round(attempts),
        lastContactAttemptTimestamp: field.iso('lastContactAttemptTimestamp'),
        receiverCallLogScreenshot: field.file('receiverCallLogScreenshot'),
        waitDurationMinutes: Math.round(wait),
        arrivalEvidencePhoto: field.file('arrivalEvidencePhoto'),
        failureEvidencePhotos: field.files('failureEvidencePhotos'),
        opsEscalated: true,
        opsEscalationTimestamp: field.iso('opsEscalationTimestamp') ?? now,
        podSubmittedTimestamp: now,
        driverCurrentLatitude: position.latitude,
        driverCurrentLongitude: position.longitude,
        podRemarks: field.text('failedPodRemarks') || undefined,
      });
      goToStep(data?.nextStep, 'disposition');
    });

  return (
    <Screen>
      <Title>Delivery could not be completed</Title>
      <Subtitle>
        Record your proof of attempt. Ops then tells you what to do with the
        cargo.
      </Subtitle>
      <SelectField
        name="failureReason"
        label="Failure reason *"
        options={reasons}
      />
      <TextField
        name="failureRemarks"
        label="What happened? *"
        placeholder="Reached at 17:00. Gate locked. Called 3 times, no answer."
        multiline
      />
      <Grid>
        <TextField
          name="contactAttempts"
          label="Calls made *"
          keyboardType="number-pad"
        />
        <TextField
          name="waitDurationMinutes"
          label="Waited (min) *"
          keyboardType="number-pad"
        />
      </Grid>
      <DateField
        name="lastContactAttemptTimestamp"
        label="Last call at *"
        withTime
      />
      <FileField
        name="receiverCallLogScreenshot"
        label="Call log screenshot *"
        imagesOnly
      />
      <FileField
        name="arrivalEvidencePhoto"
        label="Truck at the gate photo *"
        imagesOnly
      />
      <FileField
        name="failureEvidencePhotos"
        label="Closed dock / gate photos (min 2) *"
        imagesOnly
        multiple
      />
      <FieldShell label="Ops informed *">
        <CheckField
          name="opsEscalated"
          label="I called Ops before leaving the consignee."
        />
      </FieldShell>
      <DateField
        name="opsEscalationTimestamp"
        label="Ops informed at"
        withTime
      />
      <TextField name="failedPodRemarks" label="Other notes" multiline />
      <Button
        busy={busy}
        label="Submit failed delivery"
        variant="danger"
        onPress={submit}
      />
    </Screen>
  );
}
