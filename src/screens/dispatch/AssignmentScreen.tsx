import React from 'react';
import {
  Button,
  Card,
  Grid,
  Muted,
  Pill,
  Row,
  Screen,
  SelectField,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  field,
  getSession,
  goToStep,
  offers,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

const issueReasons = [
  {label: 'Illness / medical emergency', value: 'HEALTH_ISSUE'},
  {label: 'Vehicle or reefer problem', value: 'VEHICLE_ISSUE'},
  {label: 'Keys / documents unavailable', value: 'KEYS_UNAVAILABLE'},
  {label: 'Driving hours exceeded', value: 'SHIFT_HOURS_EXCEEDED'},
  {label: 'Other', value: 'OTHER'},
];

/** An employed driver confirms the trip their fleet owner assigned. */
export function AssignmentScreen() {
  const {busy, run} = useSubmit();
  const tripId = getSession().tripId;

  const confirm = () =>
    run(async () => {
      const {data, message} = await offers.confirmAssignment(activeTripId(), {
        action: 'CONFIRM',
      });
      toast(message || 'Trip confirmed');
      goToStep(data?.nextStep, 'pretrip');
    });

  const reject = () =>
    run(async () => {
      const reason = field.text('rejectionReason');
      check(reason, 'Select the issue you are reporting');
      const {message} = await offers.confirmAssignment(activeTripId(), {
        action: 'REJECT',
        rejectionReason: reason,
        rejectionRemarks: field.text('rejectionRemarks') || undefined,
      });
      toast(message || 'Issue reported to your fleet owner');
      go('home');
    });

  return (
    <Screen>
      <Title>Confirm your assignment</Title>
      <Subtitle>
        Your fleet owner assigned this trip to you. Confirm it, or report an
        issue so they can reassign it.
      </Subtitle>
      <Card>
        <Row>
          <Strong>{tripId ? `Trip ${tripId}` : 'No trip loaded'}</Strong>
          <Pill label="Awaiting you" tone="warn" />
        </Row>
        <Muted>
          Check the vehicle number and pickup time before confirming.
        </Muted>
      </Card>
      <Button
        busy={busy}
        label="Confirm & start pre-trip"
        next
        onPress={confirm}
      />
      <SelectField
        name="rejectionReason"
        label="Can't take it? Choose the issue"
        options={issueReasons}
      />
      <TextField name="rejectionRemarks" label="Details" multiline />
      <Grid>
        <Button
          busy={busy}
          label="Report issue"
          variant="danger"
          onPress={reject}
        />
      </Grid>
    </Screen>
  );
}
