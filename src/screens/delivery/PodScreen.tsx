import React from 'react';
import {
  Button,
  CheckField,
  FileField,
  Notice,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  delivery,
  field,
  goToStep,
  useSubmit,
  withCountryCode,
} from '../../api';
import type {DeliveryOutcome} from '../../api';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {claimFields, partialFields, rejectionFields} from './podFields';

const methods = [
  {label: 'Receiver OTP', value: 'OTP'},
  {label: 'Signature photo (no OTP)', value: 'SIGNATURE'},
];

const titles: Partial<Record<DeliveryOutcome, string>> = {
  PARTIAL_ACCEPTANCE: 'Partial acceptance',
  EXCURSION_CLAIM: 'Accepted with excursion claim',
  FULL_REJECTION: 'Full rejection',
};

/** Receiver sign-off for full, partial, excursion and rejection outcomes. */
export function PodScreen() {
  const {busy, run} = useSubmit();
  const [outcome] = useField<DeliveryOutcome>(
    'deliveryOutcome',
    'FULL_ACCEPTANCE',
  );
  const [method] = useField('receiverVerificationMethod', 'OTP');
  const useOtp = method === 'OTP';
  const rejected = outcome === 'FULL_REJECTION';

  const submit = () =>
    run(async () => {
      const details =
        outcome === 'PARTIAL_ACCEPTANCE'
          ? partialFields()
          : outcome === 'EXCURSION_CLAIM'
          ? claimFields()
          : rejected
          ? rejectionFields()
          : {};
      check(field.text('receiverName'), 'Enter the receiver name');
      check(
        field.text('receiverDesignation'),
        'Enter the receiver designation',
      );
      check(
        !useOtp || /^\d{6}$/.test(field.text('receiverOtp')),
        'Enter the 6-digit receiver OTP',
      );
      check(
        useOtp || field.file('receiverSignaturePhoto'),
        'Add a photo of the receiver signature',
      );
      check(
        field.files('podPhotos').length,
        'Add a photo of the signed lorry receipt',
      );
      check(
        field.bool('lorryReceiptAcknowledged'),
        'Confirm you have the signed lorry receipt',
      );
      const tripId = activeTripId();
      const mobile = field.text('receiverContactNumber');
      const {data} = await delivery.pod(tripId, {
        deliveryOutcome: outcome,
        receiverName: field.text('receiverName'),
        receiverDesignation: field.text('receiverDesignation'),
        receiverContactNumber: mobile ? withCountryCode(mobile) : undefined,
        receiverOtp: useOtp ? field.text('receiverOtp') : undefined,
        receiverSignaturePhoto: useOtp
          ? undefined
          : field.file('receiverSignaturePhoto'),
        ...details,
        podPhotos: field.files('podPhotos'),
        receiverStampPhoto: field.file('receiverStampPhoto'),
        lorryReceiptAcknowledged: true,
        podRemarks: field.text('podRemarks') || undefined,
        podSubmittedTimestamp: new Date().toISOString(),
      });
      if (rejected) {
        goToStep(data?.nextStep, 'disposition');
        return;
      }
      const {message} = await delivery.submitEpod(tripId, {
        driverConfirmedAccuracy: true,
        shareWithShipper: true,
        shareWithConsignee: true,
        finalSubmitTimestamp: new Date().toISOString(),
      });
      toast(message || 'Proof of delivery submitted');
      goToStep(data?.nextStep, 'closeout');
    });

  return (
    <Screen>
      <Title>Proof of delivery</Title>
      <Subtitle>
        {titles[outcome] ?? 'Full acceptance'} · the receiver signs off with an
        OTP or a signature.
      </Subtitle>
      <TextField name="receiverName" label="Receiver full name *" />
      <TextField
        name="receiverDesignation"
        label="Receiver designation *"
        placeholder="Store Manager"
      />
      <TextField
        name="receiverContactNumber"
        label="Receiver mobile"
        keyboardType="number-pad"
        maxLength={10}
      />
      <SelectField
        name="receiverVerificationMethod"
        label="Verification *"
        options={methods}
      />
      {useOtp ? (
        <TextField
          name="receiverOtp"
          label="Receiver OTP *"
          keyboardType="number-pad"
          maxLength={6}
        />
      ) : (
        <FileField
          name="receiverSignaturePhoto"
          label="Receiver signature photo *"
          imagesOnly
        />
      )}
      <FileField
        name="podPhotos"
        label="Signed lorry receipt photo *"
        imagesOnly
        multiple
      />
      <FileField
        name="receiverStampPhoto"
        label="Receiver stamp photo"
        imagesOnly
      />
      <TextField name="podRemarks" label="Remarks" multiline />
      <CheckField
        name="lorryReceiptAcknowledged"
        label="I have the signed lorry receipt in hand."
      />
      {rejected ? null : (
        <Notice>
          The e-POD is shared with the shipper and consignee after you submit.
        </Notice>
      )}
      <Button
        busy={busy}
        label="Submit proof of delivery"
        next
        onPress={submit}
      />
    </Screen>
  );
}
