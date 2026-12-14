import React from 'react';
import {
  Button,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  check,
  field,
  fleet,
  useApiData,
  useSubmit,
  withCountryCode,
} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

export function InviteDriverScreen() {
  const {busy, run} = useSubmit();
  const {data} = useApiData(async () => (await fleet.overview()).data);
  const vehicles = (data?.vehicles ?? []).map(item => ({
    label: item.registrationNumber,
    value: item.vehicleId,
  }));

  const submit = () =>
    run(async () => {
      const mobile = field.text('inviteDriverMobile');
      check(field.text('inviteDriverName'), 'Enter the driver name');
      check(/^\d{10}$/.test(mobile), 'Enter the 10-digit mobile number');
      const {message} = await fleet.inviteDriver({
        driverName: field.text('inviteDriverName'),
        driverMobileNumber: withCountryCode(mobile),
        defaultAssignedVehicleId: field.text('inviteVehicleId') || undefined,
      });
      toast(message || 'Invitation sent');
      go('fleet');
    });

  return (
    <Screen>
      <Title>Invite a driver</Title>
      <Subtitle>
        The driver gets an SMS and joins your fleet after KYC.
      </Subtitle>
      <TextField name="inviteDriverName" label="Driver full name *" />
      <TextField
        name="inviteDriverMobile"
        label="Driver mobile number *"
        keyboardType="number-pad"
        maxLength={10}
      />
      {vehicles.length ? (
        <SelectField
          name="inviteVehicleId"
          label="Default vehicle (optional)"
          options={vehicles}
        />
      ) : null}
      <Button busy={busy} label="Send invitation" onPress={submit} />
    </Screen>
  );
}
