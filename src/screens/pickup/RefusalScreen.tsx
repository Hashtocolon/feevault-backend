import React from 'react';
import {
  Button,
  CheckField,
  FileField,
  Grid,
  Notice,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {activeTripId, check, field, trips, useSubmit} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

const reasons = [
  {label: 'Product too warm', value: 'PRODUCT_TOO_WARM'},
  {label: 'Cargo damaged', value: 'CARGO_DAMAGED'},
  {label: 'Wrong packaging', value: 'WRONG_PACKAGING'},
  {label: 'Leaking / contaminated', value: 'WET_LEAKING'},
  {label: 'Wrong cargo / labels missing', value: 'INCORRECT_CARGO'},
  {label: 'Other', value: 'OTHER'},
];

const units = [
  {label: 'Boxes', value: 'BOXES'},
  {label: 'Cartons', value: 'CARTONS'},
  {label: 'Pallets', value: 'PALLETS'},
];

export function RefusalScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const loaded = field.number('totalLoadedCount');
      const refused = field.number('refusedCount');
      check(field.text('refusalReason'), 'Choose the refusal reason');
      check(loaded !== undefined, 'Enter the total count offered');
      check(
        refused !== undefined && refused > 0 && refused <= loaded,
        'Enter how many units you refused',
      );
      check(field.text('refusalRemarks'), 'Describe why you refused');
      check(
        field.text('shipperRepresentativeName'),
        'Enter the shipper representative name',
      );
      check(
        field.files('refusalEvidencePhotos').length,
        'Add at least one evidence photo',
      );
      const {message} = await trips.cargoRefusal(activeTripId(), {
        refusalReason: field.text('refusalReason'),
        measuredTempCelsius: field.number('measuredTempCelsius'),
        totalLoadedCount: loaded,
        refusedCount: refused,
        quantityUnit: field.text('quantityUnit') || 'BOXES',
        refusalRemarks: field.text('refusalRemarks'),
        shipperRepresentativeName: field.text('shipperRepresentativeName'),
        shipperAcknowledgementPhoto: field.file('shipperAcknowledgementPhoto'),
        refusalEvidencePhotos: field.files('refusalEvidencePhotos'),
        detentionClaimRequired: field.bool('detentionClaimRequired'),
      });
      toast(message || 'Refusal recorded. Ops has been notified.');
      go('home');
    });

  return (
    <Screen>
      <Title>Refuse unsafe cargo</Title>
      <Subtitle>
        Record what is wrong. Ops and the customer are notified at once.
      </Subtitle>
      <SelectField
        name="refusalReason"
        label="Refusal reason *"
        options={reasons}
      />
      <TextField
        name="measuredTempCelsius"
        label="Measured core temperature °C"
        signed
      />
      <Grid>
        <TextField
          name="totalLoadedCount"
          label="Total offered *"
          keyboardType="number-pad"
        />
        <TextField
          name="refusedCount"
          label="Refused *"
          keyboardType="number-pad"
        />
      </Grid>
      <SelectField name="quantityUnit" label="Unit" options={units} />
      <TextField name="refusalRemarks" label="Detailed notes *" multiline />
      <TextField
        name="shipperRepresentativeName"
        label="Shipper representative *"
      />
      <FileField
        name="shipperAcknowledgementPhoto"
        label="Shipper acknowledgement photo"
        imagesOnly
      />
      <FileField
        name="refusalEvidencePhotos"
        label="Evidence photos *"
        imagesOnly
        multiple
      />
      <CheckField
        name="detentionClaimRequired"
        label="Claim detention for the waiting time"
      />
      <Notice tone="bad">
        Do not load unsafe cargo. Ops decides whether to wait, reschedule or
        cancel.
      </Notice>
      <Button
        busy={busy}
        label="Submit refusal report"
        variant="danger"
        onPress={submit}
      />
    </Screen>
  );
}
