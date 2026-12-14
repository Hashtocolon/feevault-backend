import React from 'react';
import {
  Button,
  Card,
  Grid,
  Heading,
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
import {getField} from '../../state/formStore';
import {DoorTimer} from './DoorTimer';

const overrunReasons = [
  {label: 'Closed within the limit', value: 'NOT_EXCEEDED'},
  {label: 'Large unload', value: 'LARGE_UNLOAD'},
  {label: 'Receiver staff slow', value: 'RECEIVER_DELAY'},
  {label: 'Dock busy / no forklift', value: 'DOCK_CONGESTION'},
  {label: 'Other', value: 'OTHER'},
];

export function DeliveryArrivalScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const openedAt = getField<number | null>('delivery_door_opened_at');
      const temperature = field.number('finalChamberTempAtArrivalCelsius');
      check(temperature !== undefined, 'Enter the chamber temperature');
      check(openedAt, 'Start the door timer when you open the door');
      const position = await currentPosition();
      check(position, 'Turn on location to confirm you reached the consignee.');
      const closedAt = Date.now();
      const {data} = await delivery.arrival(activeTripId(), {
        arrivalLatitude: position.latitude,
        arrivalLongitude: position.longitude,
        arrivalTimestamp: new Date(openedAt).toISOString(),
        odometerAtDeliveryKm: field.number('odometerAtDeliveryKm'),
        compartmentNumber: field.number('deliveryCompartmentNumber') ?? 1,
        finalChamberTempAtArrivalCelsius: temperature,
        doorOpenTimestamp: new Date(openedAt).toISOString(),
        doorCloseTimestamp: new Date(closedAt).toISOString(),
        doorOpenDurationSeconds: Math.round((closedAt - openedAt) / 1000),
        doorExceededReason: field.text('doorExceededReason') || 'NOT_EXCEEDED',
      });
      goToStep(data?.nextStep, 'handover');
    });

  return (
    <Screen>
      <Title>Arrived at consignee</Title>
      <Subtitle>
        Record the chamber temperature, then time the door while unloading.
      </Subtitle>
      <Grid>
        <TextField
          name="odometerAtDeliveryKm"
          label="Odometer (km)"
          keyboardType="number-pad"
        />
        <TextField
          name="deliveryCompartmentNumber"
          label="Compartment no. *"
          initial="1"
          keyboardType="number-pad"
          maxLength={1}
        />
      </Grid>
      <TextField
        name="finalChamberTempAtArrivalCelsius"
        label="Chamber temperature on arrival °C *"
        signed
      />
      <Card>
        <Heading>Door timer</Heading>
        <DoorTimer />
        <SelectField
          name="doorExceededReason"
          label="If the door stayed open too long, why?"
          options={overrunReasons}
        />
        <Button
          busy={busy}
          label="Door closed · Continue to handover"
          next
          onPress={submit}
        />
      </Card>
    </Screen>
  );
}
