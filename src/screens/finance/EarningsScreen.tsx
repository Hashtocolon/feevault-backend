import React from 'react';
import {
  Button,
  Card,
  Eyebrow,
  Figure,
  Grid,
  Heading,
  Hero,
  LoadState,
  Muted,
  Pill,
  Row,
  Screen,
  Stat,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {finance, getSession, useApiData} from '../../api';
import {go} from '../../navigation/navigation';
import {inr, label, statusTone} from '../../utils/format';
import {monthKey, monthName} from './month';

function Line({name, amount}: {name: string; amount: number}) {
  return (
    <Row>
      <Muted>{name}</Muted>
      <Strong>{inr(amount)}</Strong>
    </Row>
  );
}

export function EarningsScreen() {
  const month = monthKey();
  const tripId = getSession().tripId;
  const statements = useApiData(
    async () => (await finance.statements(month)).data,
  );
  const settlement = useApiData(
    tripId ? async () => (await finance.settlement(tripId)).data : null,
  );
  const summary = statements.data?.summary;
  const trip = settlement.data;

  return (
    <Screen>
      <Title>Earnings & payouts</Title>
      <Subtitle>Your net payout after commission and TDS.</Subtitle>
      <LoadState
        error={statements.error}
        loading={statements.loading && !summary}
        onRetry={statements.reload}
      />
      {summary ? (
        <>
          <Hero>
            <Eyebrow>{`${monthName(
              month,
            ).toUpperCase()} · NET PAYOUT`}</Eyebrow>
            <Title light>{inr(summary.totalNetPayoutInr)}</Title>
            <Muted light>
              {`${summary.completedTripsCount} completed trips`}
            </Muted>
          </Hero>
          <Grid>
            <Stat
              label="Average per trip"
              value={inr(summary.averageTripEarningInr)}
            />
            <Stat
              label="TDS deducted"
              value={inr(summary.totalTdsDeductedInr)}
            />
            <Stat label="On hold" value={inr(summary.pendingOnHoldAmountInr)} />
          </Grid>
        </>
      ) : null}
      {trip ? (
        <Card>
          <Row>
            <Heading>{`Trip ${trip.tripId}`}</Heading>
            <Pill
              label={label(trip.settlement.payoutStatus)}
              tone={statusTone(trip.settlement.payoutStatus)}
            />
          </Row>
          {trip.route ? <Muted>{trip.route}</Muted> : null}
          <Line name="Base freight" amount={trip.commercials.baseFreightInr} />
          <Line
            name="Reefer surcharge"
            amount={trip.commercials.reeferSurchargeInr}
          />
          <Line name="Tolls" amount={trip.commercials.approvedTollsInr} />
          <Line name="Expenses" amount={trip.commercials.approvedExpensesInr} />
          <Line
            name="Detention"
            amount={trip.commercials.detentionCompensationInr}
          />
          <Line
            name="Temperature bonus"
            amount={trip.commercials.tempComplianceBonusInr}
          />
          <Line
            name="Commission"
            amount={-trip.deductions.platformCommissionInr}
          />
          <Line name="TDS" amount={-trip.deductions.tdsInr} />
          <Line
            name="Fuel advance"
            amount={-trip.deductions.fuelAdvanceDeductedInr}
          />
          <Row>
            <Strong>Net payable</Strong>
            <Figure>{inr(trip.settlement.netPayableInr)}</Figure>
          </Row>
          {trip.settlement.payoutUtrNumber ? (
            <Muted>{`UTR ${trip.settlement.payoutUtrNumber}`}</Muted>
          ) : null}
        </Card>
      ) : null}
      <Button
        label="Statements & payout history"
        next
        onPress={() => go('statements')}
      />
    </Screen>
  );
}
