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
import {
  activeTripId,
  check,
  currentPosition,
  field,
  trips,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';

const types = [
  {label: 'Toll plaza', value: 'TOLL_PLAZA'},
  {label: 'State border checkpost', value: 'STATE_BORDER_CHECKPOST'},
  {label: 'Rest stop', value: 'REST_STOP'},
  {label: 'Route delay', value: 'ROUTE_DELAY'},
  {label: 'Reached destination', value: 'REACHED_DESTINATION'},
];

export function MilestoneScreen() {
  const {busy, run} = useSubmit();
  const [type] = useField('milestoneType', '');
  const toll = type === 'TOLL_PLAZA';

  const submit = () =>
    run(async () => {
      check(type, 'Choose the milestone type');
      check(field.text('checkpointName'), 'Enter the location name');
      check(
        !toll || field.number('tollAmountPaidInr') !== undefined,
        'Enter the toll amount',
      );
      const position = await currentPosition();
      check(position, 'Turn on location to log a milestone.');
      const {message} = await trips.checkpoint(activeTripId(), {
        milestoneType: type,
        checkpointName: field.text('checkpointName'),
        checkpointLatitude: position.latitude,
        checkpointLongitude: position.longitude,
        odometerAtCheckpointKm: field.number('odometerAtCheckpointKm'),
        tollAmountPaidInr: toll ? field.number('tollAmountPaidInr') : undefined,
        tollReceiptPhoto: toll ? field.file('tollReceiptPhoto') : undefined,
        checkpointPhoto: field.file('checkpointPhoto'),
        notes: field.text('milestoneNotes') || undefined,
      });
      toast(message || 'Milestone saved');
      go(type === 'REACHED_DESTINATION' ? 'deliveryArrival' : 'trip');
    });

  return (
    <Screen>
      <Title>Log a milestone</Title>
      <Subtitle>
        Record tolls, checkposts, rest stops and delays on the way.
      </Subtitle>
      <SelectField
        name="milestoneType"
        label="Milestone type *"
        options={types}
      />
      <TextField
        name="checkpointName"
        label="Location / checkpoint name *"
        placeholder="Hosur Toll Plaza, NH-44"
      />
      <TextField
        name="odometerAtCheckpointKm"
        label="Odometer (km)"
        keyboardType="number-pad"
      />
      {toll ? (
        <Grid>
          <TextField
            name="tollAmountPaidInr"
            label="Toll paid ₹ *"
            keyboardType="decimal-pad"
          />
          <FileField name="tollReceiptPhoto" label="Toll receipt" imagesOnly />
        </Grid>
      ) : null}
      <FileField name="checkpointPhoto" label="Photo" imagesOnly />
      <TextField name="milestoneNotes" label="Notes" multiline />
      <Button busy={busy} label="Save milestone" onPress={submit} />
    </Screen>
  );
}
