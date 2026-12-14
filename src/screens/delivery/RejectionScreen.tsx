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
import {useSubmit} from '../../api';
import {go} from '../../navigation/navigation';
import {quantityUnits, rejectionFields} from './podFields';

const reasons = [
  {label: 'Whole load out of temperature', value: 'TEMP_BREACH_ENTIRE_LOAD'},
  {label: 'Wrong product', value: 'WRONG_PRODUCT'},
  {label: 'Expired goods', value: 'EXPIRED_GOODS'},
  {label: 'Contamination', value: 'CONTAMINATION'},
  {label: 'Packaging failure', value: 'PACKAGING_FAILURE'},
  {label: 'Other', value: 'OTHER'},
];

export function RejectionScreen() {
  const {run} = useSubmit();

  const next = () =>
    run(async () => {
      rejectionFields();
      go('pod');
    });

  return (
    <Screen>
      <Title>Full rejection</Title>
      <Subtitle>
        The receiver refuses the whole load. Keep the reefer running.
      </Subtitle>
      <SelectField
        name="rejectionReason"
        label="Rejection reason *"
        options={reasons}
      />
      <TextField name="rejectionRemarks" label="Receiver remarks *" multiline />
      <Grid>
        <TextField
          name="totalRejectedCount"
          label="Rejected count *"
          keyboardType="number-pad"
        />
        <SelectField
          name="rejectionQuantityUnit"
          label="Unit *"
          options={quantityUnits}
        />
      </Grid>
      <FileField
        name="rejectionPhotos"
        label="Evidence photos *"
        imagesOnly
        multiple
      />
      <FileField
        name="receiverRefusalLetterPhoto"
        label="Receiver refusal letter"
        imagesOnly
      />
      <TextField
        name="rejectionIotLogReference"
        label="IoT alarm log reference"
      />
      <CheckField
        initial
        name="cargoRetainedInTruck"
        label="Cargo is still in the truck"
      />
      <Notice tone="bad">
        After the receiver signs, Ops tells you what to do with the cargo.
      </Notice>
      <Button label="Continue to receiver sign-off" next onPress={next} />
    </Screen>
  );
}
