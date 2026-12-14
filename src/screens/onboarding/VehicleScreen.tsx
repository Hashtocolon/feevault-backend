import React from 'react';
import {
  Button,
  DateField,
  FileField,
  Grid,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  check,
  field,
  goToStep,
  onboarding,
  updateSession,
  useSubmit,
} from '../../api';

const vehicleClasses = [
  {label: 'Reefer mini', value: 'REEFER_MINI'},
  {label: 'Reefer 14 ft', value: 'REEFER_14FT'},
  {label: 'Reefer 17 ft', value: 'REEFER_17FT'},
  {label: 'Reefer 24 ft', value: 'REEFER_24FT'},
];

type VehicleFormProps = {
  saveLabel: string;
  /** Runs after the server saves the vehicle. */
  onSaved: (nextStep?: string) => void;
};

/** Vehicle registration fields, shared with the fleet owner's Add vehicle. */
export function VehicleForm({saveLabel, onSaved}: VehicleFormProps) {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const vehicleNumber = field
        .text('vehicleNumber')
        .toUpperCase()
        .replace(/[\s-]/g, '');
      check(vehicleNumber, 'Enter the vehicle registration number');
      check(field.text('vehicleClass'), 'Choose the vehicle class');
      check(field.number('payloadCapacityKg'), 'Enter the payload capacity');
      check(field.date('fitnessExpiryDate'), 'Choose the fitness expiry date');
      check(field.date('permitExpiryDate'), 'Choose the permit expiry date');
      check(field.file('rcPhoto'), 'Add the RC photo or scan');
      check(field.file('insuranceDoc'), 'Add the vehicle insurance document');
      const {data} = await onboarding.vehicleKyc({
        vehicleNumber,
        vehicleClass: field.text('vehicleClass'),
        payloadCapacityKg: field.number('payloadCapacityKg'),
        fitnessExpiryDate: field.date('fitnessExpiryDate'),
        permitExpiryDate: field.date('permitExpiryDate'),
        rcPhoto: field.file('rcPhoto'),
        insuranceDoc: field.file('insuranceDoc'),
        goodsInsuranceDoc: field.file('goodsInsuranceDoc'),
      });
      if (data?.vehicleId) {
        updateSession({vehicleId: data.vehicleId});
      }
      onSaved(data?.nextStep);
    });

  return (
    <>
      <TextField
        name="vehicleNumber"
        label="Vehicle registration number *"
        placeholder="KA01AB1234"
      />
      <Grid>
        <SelectField
          name="vehicleClass"
          label="Vehicle class *"
          options={vehicleClasses}
        />
        <TextField
          name="payloadCapacityKg"
          label="Payload capacity (kg) *"
          keyboardType="number-pad"
        />
      </Grid>
      <Grid>
        <DateField name="fitnessExpiryDate" label="Fitness expiry *" />
        <DateField name="permitExpiryDate" label="Permit expiry *" />
      </Grid>
      <FileField name="rcPhoto" label="RC photo or scan *" />
      <FileField name="insuranceDoc" label="Vehicle insurance *" />
      <FileField
        name="goodsInsuranceDoc"
        label="Goods-in-transit insurance (optional)"
      />
      <Button busy={busy} label={saveLabel} next onPress={submit} />
    </>
  );
}

export function VehicleScreen() {
  return (
    <Screen>
      <Title>Register your vehicle</Title>
      <Subtitle>
        Only approved refrigerated vehicles with valid documents can be assigned
        to FTL jobs.
      </Subtitle>
      <VehicleForm
        saveLabel="Save vehicle"
        onSaved={nextStep => goToStep(nextStep, 'hygiene')}
      />
    </Screen>
  );
}
