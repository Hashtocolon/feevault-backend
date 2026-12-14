import React from 'react';
import {
  Button,
  CheckField,
  FileField,
  Screen,
  SelectField,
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
import {useField} from '../../state/formStore';

const methods = [
  {label: 'Shipper OTP', value: 'OTP'},
  {label: 'Signature photo (no network / no OTP)', value: 'SIGNATURE'},
];

export function ShipperSignoffScreen() {
  const {busy, run} = useSubmit();
  const [method] = useField('shipperVerificationMethod', 'OTP');
  const useOtp = method === 'OTP';

  const submit = () =>
    run(async () => {
      check(
        field.text('shipperContactName'),
        'Enter the shipper representative name and designation',
      );
      check(
        !useOtp || /^\d{6}$/.test(field.text('shipperOtp')),
        'Enter the 6-digit shipper OTP',
      );
      check(
        useOtp || field.file('shipperSignaturePhoto'),
        'Add a photo of the shipper signature',
      );
      check(field.text('lorryReceiptNumber'), 'Enter the lorry receipt number');
      check(
        field.bool('driverConfirmationCheck'),
        'Confirm the temperature, counts and seal details',
      );
      const {data} = await trips.shipperSignoff(activeTripId(), {
        shipperContactName: field.text('shipperContactName'),
        shipperOtp: useOtp ? field.text('shipperOtp') : undefined,
        shipperSignaturePhoto: useOtp
          ? undefined
          : field.file('shipperSignaturePhoto'),
        lorryReceiptNumber: field.text('lorryReceiptNumber'),
        driverConfirmationCheck: true,
        pickupCompletedTimestamp: new Date().toISOString(),
      });
      goToStep(data?.nextStep, 'trip');
    });

  return (
    <Screen>
      <Title>Shipper sign-off</Title>
      <Subtitle>
        The shipper confirms loading with an OTP, or a signature photo when
        there is no network.
      </Subtitle>
      <TextField
        name="shipperContactName"
        label="Shipper representative & designation *"
        placeholder="Ramesh S, Dispatch Manager"
      />
      <SelectField
        name="shipperVerificationMethod"
        label="Verification *"
        options={methods}
      />
      {useOtp ? (
        <TextField
          name="shipperOtp"
          label="Shipper OTP *"
          keyboardType="number-pad"
          maxLength={6}
        />
      ) : (
        <FileField
          name="shipperSignaturePhoto"
          label="Shipper signature photo *"
          imagesOnly
        />
      )}
      <TextField
        name="lorryReceiptNumber"
        label="Lorry receipt (LR) number *"
        placeholder="LR-BLR-2026-00482"
      />
      <CheckField
        name="driverConfirmationCheck"
        label="Loading temperature, counts and seal details are correct."
      />
      <Button
        busy={busy}
        label="Confirm loading completed → start trip"
        onPress={submit}
      />
    </Screen>
  );
}
