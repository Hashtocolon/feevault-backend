import React from 'react';
import {
  Button,
  Card,
  CheckField,
  FileField,
  Grid,
  Heading,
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

/** Checklist items, named as in the API. */
const checks = [
  ['tyresBrakesLights', 'Tyres, lights, indicators and brakes roadworthy'],
  ['reeferCompressorFanBelt', 'Reefer engine, compressor and fan belt checked'],
  ['compartmentSanitised', 'Compartment clean, dry and odour-free'],
  ['doorSealsAirtight', 'Door seals and gaskets airtight'],
  [
    'documentsInTruck',
    'RC, insurance, fitness, permit and e-way bill in cabin',
  ],
  ['iotSensorsActive', 'IoT temperature logger on and active'],
  [
    'emergencyKitPresent',
    'Fire extinguisher, warning triangle and first-aid kit',
  ],
] as const;

export function PretripScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const odometerKm = field.number('odometerKm');
      const fuel = field.number('truckFuelLevelPercent');
      const diesel = field.number('reeferDieselLiters');
      check(odometerKm !== undefined, 'Enter the odometer reading');
      check(
        fuel !== undefined && fuel >= 1 && fuel <= 100,
        'Enter the fuel level between 1 and 100%',
      );
      check(diesel !== undefined, 'Enter the reefer diesel level');
      const missing = checks.find(([name]) => !field.bool(name));
      check(!missing, `Confirm: ${missing?.[1]}`);
      check(
        field.files('compartmentPhotos').length,
        'Add at least one compartment photo',
      );
      const checklist = Object.fromEntries(
        checks.map(([name]) => [name, field.bool(name)]),
      );
      const {data} = await trips.pretripChecklist(activeTripId(), {
        odometerKm: Math.round(odometerKm),
        truckFuelLevelPercent: Math.round(fuel),
        reeferDieselLiters: diesel,
        ...checklist,
        checklist,
        compartmentPhotos: field.files('compartmentPhotos'),
      });
      goToStep(data?.nextStep, 'precool');
    });

  return (
    <Screen>
      <Title>Vehicle inspection</Title>
      <Subtitle>
        Complete every check before dispatch. The photos are evidence for the
        trip inspection.
      </Subtitle>
      <Grid>
        <TextField
          name="odometerKm"
          label="Odometer (km) *"
          keyboardType="number-pad"
        />
        <TextField
          name="truckFuelLevelPercent"
          label="Truck fuel level % *"
          keyboardType="number-pad"
          maxLength={3}
        />
      </Grid>
      <TextField
        name="reeferDieselLiters"
        label="Reefer diesel (litres) *"
        keyboardType="decimal-pad"
      />
      <Card>
        <Heading>Roadworthiness checklist</Heading>
        {checks.map(([name, text]) => (
          <CheckField key={name} name={name} label={text} />
        ))}
      </Card>
      <FileField
        name="compartmentPhotos"
        label="Compartment interior & door seal photos *"
        imagesOnly
        multiple
      />
      <Button busy={busy} label="Submit inspection" next onPress={submit} />
    </Screen>
  );
}
