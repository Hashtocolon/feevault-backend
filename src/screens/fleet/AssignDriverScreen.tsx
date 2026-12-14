import React from 'react';
import {
  Button,
  LoadState,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {check, field, fleet, offers, useApiData, useSubmit} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

export function AssignDriverScreen() {
  const {busy, run} = useSubmit();
  const {data, error, loading, reload} = useApiData(
    async () => (await fleet.overview()).data,
  );
  const vehicles = (data?.vehicles ?? []).map(item => ({
    label: item.registrationNumber,
    value: item.vehicleId,
  }));
  const drivers = (data?.drivers ?? []).map(item => ({
    label: item.name,
    value: item.driverId,
  }));

  const submit = () =>
    run(async () => {
      const vehicleId = field.text('assignVehicleId');
      const driverId = field.text('assignDriverId');
      const tripId = field.text('assignTripId');
      check(vehicleId, 'Choose a vehicle');
      check(driverId, 'Choose a driver');
      const {message} = tripId
        ? await offers.ownerAssign(tripId, {vehicleId, driverId})
        : await fleet.assignDriver(vehicleId, {
            driverId,
            assignmentRemarks: field.text('assignmentRemarks') || undefined,
          });
      toast(
        message ||
          (tripId ? 'Trip sent to the driver to confirm' : 'Driver assigned'),
      );
      go('fleet');
    });

  return (
    <Screen>
      <Title>Assign driver & vehicle</Title>
      <Subtitle>
        Set a vehicle's driver. Add a trip ID to assign an offered trip too.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      <SelectField
        name="assignVehicleId"
        label="Vehicle *"
        options={vehicles}
      />
      <SelectField name="assignDriverId" label="Driver *" options={drivers} />
      <TextField
        name="assignTripId"
        label="Trip ID (only to assign an offered trip)"
        placeholder="CR-FTL-2086"
      />
      <TextField name="assignmentRemarks" label="Note" multiline />
      <Button busy={busy} label="Assign & notify driver" onPress={submit} />
    </Screen>
  );
}
