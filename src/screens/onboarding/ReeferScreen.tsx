import React from 'react';
import {
  Button,
  DateField,
  FileField,
  Grid,
  Screen,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  check,
  field,
  getSession,
  goToStep,
  home,
  onboarding,
  updateSession,
  useSubmit,
} from '../../api';

/** The vehicle from the previous step, or the one on the dashboard. */
async function vehicleId() {
  const saved = getSession().vehicleId;
  if (saved) {
    return saved;
  }
  const {data} = await home.dashboard();
  const id = data?.assignedVehicle?.vehicleId ?? null;
  updateSession({vehicleId: id});
  return id;
}

export function ReeferScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const min = field.number('minTempCapabilityCelsius');
      const max = field.number('maxTempCapabilityCelsius');
      check(field.text('reeferMake'), 'Enter the reefer make');
      check(field.text('reeferModel'), 'Enter the reefer model');
      check(field.text('reeferSerialNumber'), 'Enter the unit serial number');
      check(
        min !== undefined && max !== undefined && min < max,
        'Enter the lowest and highest temperature the unit can hold',
      );
      check(
        field.date('calibrationExpiryDate'),
        'Choose the calibration expiry date',
      );
      check(field.file('calibrationCert'), 'Add the calibration certificate');
      const id = await vehicleId();
      check(id, 'Register your vehicle first');
      const {data} = await onboarding.reeferHygiene({
        vehicleId: id,
        reeferMake: field.text('reeferMake'),
        reeferModel: field.text('reeferModel'),
        reeferSerialNumber: field.text('reeferSerialNumber'),
        minTempCapabilityCelsius: min,
        maxTempCapabilityCelsius: max,
        calibrationExpiryDate: field.date('calibrationExpiryDate'),
        calibrationCert: field.file('calibrationCert'),
        pestControlCert: field.file('pestControlCert'),
        containerInteriorPhoto: field.file('containerInteriorPhoto'),
      });
      goToStep(data?.nextStep, 'bank');
    });

  return (
    <Screen>
      <Title>Reefer unit details</Title>
      <Subtitle>
        Add the cooling unit details and its temperature sensor calibration.
      </Subtitle>
      <Grid>
        <TextField
          name="reeferMake"
          label="Reefer make *"
          placeholder="Thermo King"
        />
        <TextField name="reeferModel" label="Model *" placeholder="V-500" />
      </Grid>
      <TextField name="reeferSerialNumber" label="Unit serial number *" />
      <Grid>
        <TextField
          name="minTempCapabilityCelsius"
          label="Lowest temp °C *"
          placeholder="-25"
          signed
        />
        <TextField
          name="maxTempCapabilityCelsius"
          label="Highest temp °C *"
          placeholder="15"
          signed
        />
      </Grid>
      <DateField name="calibrationExpiryDate" label="Calibration expiry *" />
      <FileField
        name="calibrationCert"
        label="NABL calibration certificate *"
      />
      <Button busy={busy} label="Save reefer details" next onPress={submit} />
    </Screen>
  );
}
