import React from 'react';
import {
  Button,
  Card,
  CheckField,
  Heading,
  Hero,
  Muted,
  Pill,
  Screen,
  StarField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  field,
  finance,
  getSession,
  goToStep,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';

const ratings = [
  ['overallRating', 'Overall trip *'],
  ['pickupReadiness', 'Cargo ready at pickup *'],
  ['dockExperience', 'Dock & parking *'],
  ['shipperRating', 'Shipper team *'],
  ['consigneeRating', 'Receiver team *'],
  ['opsTeamRating', 'Zoop Ops desk'],
] as const;

export function CloseoutScreen() {
  const {busy, run} = useSubmit();
  const tripId = getSession().tripId;

  const rate = () =>
    run(async () => {
      const stars = Object.fromEntries(
        ratings.map(([name]) => [name, field.number(name) ?? 0]),
      );
      const missing = ratings.find(
        ([name, text]) => text.endsWith('*') && !stars[name],
      );
      check(!missing, `Rate: ${missing?.[1].replace(' *', '')}`);
      const {data, message} = await finance.rate(activeTripId(), {
        ...stars,
        opsTeamRating: stars.opsTeamRating || undefined,
        wouldDriveAgain: field.bool('wouldDriveAgain'),
        comments: field.text('ratingComments') || undefined,
        ratingSubmittedTimestamp: new Date().toISOString(),
      });
      toast(message || 'Thanks for rating the trip');
      goToStep(data?.nextStep, 'earnings');
    });

  return (
    <Screen>
      <Title>Trip close-out</Title>
      <Subtitle>
        Add your expenses, then rate the trip to unlock payout.
      </Subtitle>
      <Hero>
        <Pill label="POD submitted" tone="lime" />
        <Title light>Trip completed</Title>
        {tripId ? <Muted light>{`Trip ${tripId}`}</Muted> : null}
      </Hero>
      <Button
        icon="receipt"
        label="Add trip expenses"
        variant="soft"
        onPress={() => go('expenses')}
      />
      <Card>
        <Heading>Rate this trip</Heading>
        {ratings.map(([name, text]) => (
          <StarField key={name} label={text} name={name} />
        ))}
        <CheckField
          initial
          name="wouldDriveAgain"
          label="I would take trips for this client again"
        />
        <TextField name="ratingComments" label="Comments" multiline />
        <Button busy={busy} label="Submit rating" next onPress={rate} />
      </Card>
    </Screen>
  );
}
