import React from 'react';
import {
  Button,
  CheckField,
  DateField,
  FieldShell,
  FileField,
  Grid,
  Screen,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  field,
  goToStep,
  trips,
  useSubmit,
} from '../../api';

export function LoadingScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const pallets = field.number('palletCount');
      const cartons = field.number('cartonCount');
      const opened = field.iso('doorOpenTimestamp');
      const closed = field.iso('doorCloseTimestamp');
      check(pallets !== undefined, 'Enter the pallet count');
      check(cartons !== undefined, 'Enter the carton count');
      check(opened && closed, 'Choose when the door opened and closed');
      const seconds = Math.round(
        (new Date(closed).getTime() - new Date(opened).getTime()) / 1000,
      );
      check(seconds >= 0, 'The door must close after it opened');
      check(field.text('boltSealNumber'), 'Enter the bolt seal number');
      check(field.file('boltSealPhoto'), 'Add a photo of the bolt seal');
      check(
        field.files('loadingPhotos').length,
        'Add at least one loading photo',
      );
      check(
        field.bool('loadingSequenceConfirmed'),
        'Confirm the loading sequence and airflow gap',
      );
      const {data} = await trips.loading(activeTripId(), {
        compartmentNumber: field.number('loadingCompartmentNumber') ?? 1,
        palletCount: Math.round(pallets),
        cartonCount: Math.round(cartons),
        cargoDescription: field.text('cargoDescription') || undefined,
        doorOpenTimestamp: opened,
        doorCloseTimestamp: closed,
        doorOpenDurationSeconds: seconds,
        loadingSequenceConfirmed: true,
        boltSealNumber: field.text('boltSealNumber'),
        boltSealPhoto: field.file('boltSealPhoto'),
        loadingPhotos: field.files('loadingPhotos'),
      });
      goToStep(data?.nextStep, 'shipperSignoff');
    });

  return (
    <Screen>
      <Title>Record the loaded cargo</Title>
      <Subtitle>
        Capture counts, how long the door was open, and the seal.
      </Subtitle>
      <Grid>
        <TextField
          name="palletCount"
          label="Pallet count *"
          keyboardType="number-pad"
        />
        <TextField
          name="cartonCount"
          label="Carton count *"
          keyboardType="number-pad"
        />
      </Grid>
      <Grid>
        <TextField
          name="loadingCompartmentNumber"
          label="Compartment no."
          initial="1"
          keyboardType="number-pad"
          maxLength={1}
        />
        <TextField name="cargoDescription" label="Cargo description" />
      </Grid>
      <Grid>
        <DateField name="doorOpenTimestamp" label="Door opened *" withTime />
        <DateField name="doorCloseTimestamp" label="Door closed *" withTime />
      </Grid>
      <TextField
        name="boltSealNumber"
        label="Bolt seal number *"
        placeholder="SEAL-9087654"
      />
      <FileField name="boltSealPhoto" label="Seal photo *" imagesOnly />
      <FileField
        name="loadingPhotos"
        label="Loaded cargo photos *"
        imagesOnly
        multiple
      />
      <FieldShell label="Loading sequence *">
        <CheckField
          name="loadingSequenceConfirmed"
          label="Load sequence and airflow gap are correct."
        />
      </FieldShell>
      <Button
        busy={busy}
        label="Continue to shipper sign-off"
        next
        onPress={submit}
      />
    </Screen>
  );
}
