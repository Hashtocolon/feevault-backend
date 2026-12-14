import React from 'react';
import {
  Button,
  CheckField,
  DateField,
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
import {claimFields} from './podFields';

const reasons = [
  {label: 'Door open too long', value: 'DOOR_OPENED_TOO_LONG'},
  {label: 'Reefer failure', value: 'REEFER_FAILURE'},
  {label: 'Route delay', value: 'ROUTE_DELAY'},
  {label: 'Pre-cooling not enough', value: 'PRECOOLING_INSUFFICIENT'},
  {label: 'Other', value: 'OTHER'},
];

export function ClaimScreen() {
  const {run} = useSubmit();

  const next = () =>
    run(async () => {
      claimFields();
      go('pod');
    });

  return (
    <Screen>
      <Title>Temperature excursion</Title>
      <Subtitle>
        The receiver accepts the cargo but raises a temperature claim.
      </Subtitle>
      <Grid>
        <TextField
          name="excursionCompartmentNumber"
          label="Compartment no."
          initial="1"
          keyboardType="number-pad"
          maxLength={1}
        />
        <TextField
          name="excursionMaxTempRecordedCelsius"
          label="Highest temp °C *"
          signed
        />
      </Grid>
      <Grid>
        <DateField
          name="excursionStartTimestamp"
          label="Started at *"
          withTime
        />
        <TextField
          name="excursionDurationMinutes"
          label="Duration (min) *"
          keyboardType="number-pad"
        />
      </Grid>
      <SelectField name="excursionReason" label="Reason *" options={reasons} />
      <TextField
        name="iotExcursionLogReference"
        label="IoT alarm log reference"
      />
      <CheckField
        name="receiverAcceptedUnderProtest"
        label="Receiver accepted under protest"
      />
      <CheckField
        name="claimRaisedByReceiver"
        label="Receiver raised a claim"
      />
      <TextField
        name="claimReceiverRemarks"
        label="Receiver remarks"
        multiline
      />
      <FileField
        name="excursionPhotos"
        label="Evidence photos *"
        imagesOnly
        multiple
      />
      <Notice>Do not promise compensation. Ops reviews the evidence.</Notice>
      <Button label="Continue to proof of delivery" next onPress={next} />
    </Screen>
  );
}
