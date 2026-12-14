import React from 'react';
import {
  Button,
  Card,
  FileField,
  Heading,
  Muted,
  Screen,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  currentPosition,
  field,
  goToStep,
  trips,
  useSubmit,
} from '../../api';

export function PickupScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const odometer = field.number('odometerAtPickupKm');
      check(odometer !== undefined, 'Enter the odometer reading');
      const position = await currentPosition();
      check(
        position,
        'Turn on location so Zoop can confirm you reached the pickup.',
      );
      const {data} = await trips.pickupArrival(activeTripId(), {
        arrivalLatitude: position.latitude,
        arrivalLongitude: position.longitude,
        arrivalTimestamp: new Date().toISOString(),
        odometerAtPickupKm: Math.round(odometer),
        dockNumber: field.text('dockNumber') || undefined,
        arrivalNotes: field.text('arrivalNotes') || undefined,
        shipperDelayPhoto: field.file('shipperDelayPhoto'),
      });
      goToStep(data?.nextStep, 'cargoCheck');
    });

  return (
    <Screen>
      <Title>Arrived at shipper</Title>
      <Subtitle>
        Record your arrival before loading. Your GPS location and time are
        attached.
      </Subtitle>
      <TextField
        name="odometerAtPickupKm"
        label="Arrival odometer (km) *"
        keyboardType="number-pad"
      />
      <TextField name="dockNumber" label="Dock / gate" placeholder="Dock 04" />
      <Card>
        <Heading>Shipper delay (optional)</Heading>
        <Muted>
          If the shipper is not ready, note it and add a photo. Waiting charges
          start after the free window.
        </Muted>
        <TextField name="arrivalNotes" label="Notes" multiline />
        <FileField name="shipperDelayPhoto" label="Delay photo" imagesOnly />
      </Card>
      <Button
        busy={busy}
        label="Confirm reached pickup"
        next
        onPress={submit}
      />
    </Screen>
  );
}
