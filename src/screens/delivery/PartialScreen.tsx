import React from 'react';
import {
  Button,
  FileField,
  Grid,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {useSubmit} from '../../api';
import {go} from '../../navigation/navigation';
import {partialFields, quantityUnits} from './podFields';

const reasons = [
  {label: 'Damaged packaging', value: 'DAMAGED_PACKAGING'},
  {label: 'Quantity mismatch', value: 'QUANTITY_MISMATCH'},
  {label: 'Wrong item', value: 'WRONG_ITEM'},
  {label: 'Temperature breach', value: 'TEMP_BREACH'},
  {label: 'Other', value: 'OTHER'},
];

export function PartialScreen() {
  const {run} = useSubmit();

  const next = () =>
    run(async () => {
      partialFields();
      go('pod');
    });

  return (
    <Screen>
      <Title>Record accepted quantities</Title>
      <Subtitle>Accepted plus rejected must equal the loaded count.</Subtitle>
      <Grid>
        <TextField
          name="deliveredCount"
          label="Accepted *"
          keyboardType="number-pad"
        />
        <TextField
          name="rejectedCount"
          label="Rejected *"
          keyboardType="number-pad"
        />
      </Grid>
      <SelectField
        name="partialQuantityUnit"
        label="Unit *"
        options={quantityUnits}
      />
      <TextField
        name="rejectedItemDescription"
        label="Which items were rejected? *"
        placeholder="Top layer cartons, batch B, crushed corners"
        multiline
      />
      <SelectField
        name="discrepancyReason"
        label="Reason *"
        options={reasons}
      />
      <TextField
        name="discrepancyRemarks"
        label="Your note on the discrepancy *"
        multiline
      />
      <FileField
        name="quantityMismatchPhotos"
        label="Photos of rejected items (min 2) *"
        imagesOnly
        multiple
      />
      <Button label="Continue to proof of delivery" next onPress={next} />
    </Screen>
  );
}
