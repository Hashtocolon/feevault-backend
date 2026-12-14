import React, {useEffect, useState} from 'react';
import {
  Button,
  Card,
  Column,
  Eyebrow,
  Grid,
  Heading,
  LoadState,
  Muted,
  Pill,
  Row,
  Screen,
  Stat,
  Title,
} from '../../components';
import {home, setActiveTrip, useApiData} from '../../api';
import {go} from '../../navigation/navigation';
import {inr, label, percent, statusTone} from '../../utils/format';
import {DutyCard} from './DutyCard';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) {
    return 'GOOD MORNING';
  }
  return hour < 17 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
}

export function HomeScreen() {
  const {data, error, loading, reload} = useApiData(async () => {
    const {data: dashboard} = await home.dashboard();
    setActiveTrip(dashboard?.activeTrip?.tripId ?? null);
    return dashboard;
  });
  const [online, setOnline] = useState(false);

  useEffect(() => {
    if (data) {
      setOnline(data.dutyStatus === 'ONLINE');
    }
  }, [data]);

  const summary = data?.monthlySummary;
  const vehicle = data?.assignedVehicle;
  const trip = data?.activeTrip;
  const alert = data?.complianceAlerts[0];

  return (
    <Screen>
      <Row>
        <Column>
          <Eyebrow>{greeting()}</Eyebrow>
          <Title>Ready for your next run?</Title>
        </Column>
        {data ? (
          <Pill
            label={`● ${label(data.partnerStatus)}`}
            tone={statusTone(data.partnerStatus)}
          />
        ) : null}
      </Row>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? (
        <>
          <DutyCard online={online} onChange={setOnline} />
          <Grid>
            <Stat
              label="This month earnings"
              value={inr(summary?.netEarningsInr)}
              note="Net payable"
            />
            <Stat
              label="On-time performance"
              value={percent(summary?.onTimeDeliveryRatePercent)}
              note="This month"
            />
            <Stat
              label="Temperature score"
              value={percent(summary?.tempComplianceScorePercent)}
              note="Compliant trip time"
            />
            <Stat
              label="Completed trips"
              value={String(summary?.completedTrips ?? 0)}
              note="This month"
            />
          </Grid>
          <Card>
            <Row>
              <Heading>Vehicle readiness</Heading>
              <Button
                label="View"
                variant="soft"
                small
                onPress={() => go('vehicleStatus')}
              />
            </Row>
            <Muted>
              {vehicle
                ? `${vehicle.vehicleNumber} · ${vehicle.vehicleClass}`
                : 'No vehicle assigned yet'}
            </Muted>
            {alert ? (
              <Row>
                <Muted>{`${alert.title} expires in ${alert.daysRemaining} days`}</Muted>
                <Pill label={label(alert.status)} tone="warn" />
              </Row>
            ) : (
              <Muted>All documents are valid.</Muted>
            )}
          </Card>
          <Card>
            <Row>
              <Heading>Current trip</Heading>
              <Pill
                label={trip ? trip.tripId : 'No active trip'}
                tone={trip ? 'info' : 'neutral'}
              />
            </Row>
            {trip ? (
              <Button
                label="Open trip"
                next
                variant="soft"
                onPress={() => go('trip')}
              />
            ) : (
              <Muted>
                When a trip is assigned, its route and shortcuts appear here.
              </Muted>
            )}
          </Card>
        </>
      ) : null}
      <Card>
        <Row>
          <Heading>Truck location</Heading>
          <Pill label="Map view" tone="info" />
        </Row>
        <Muted>
          Open the map to see the truck marker and check GPS permission.
        </Muted>
        <Button
          icon="pin"
          label="Open live truck map"
          variant="soft"
          onPress={() => go('map')}
        />
      </Card>
      <Card>
        <Heading>Quick actions</Heading>
        <Grid>
          <Button
            icon="thermometer"
            label="Temperature log"
            stacked
            variant="soft"
            onPress={() => go('temperature')}
          />
          <Button
            icon="rupee"
            label="Earnings"
            stacked
            variant="soft"
            onPress={() => go('earnings')}
          />
          <Button
            icon="truck"
            label="My vehicle"
            stacked
            variant="soft"
            onPress={() => go('vehicleStatus')}
          />
          <Button
            icon="sos"
            label="Emergency"
            stacked
            variant="soft"
            onPress={() => go('emergency')}
          />
        </Grid>
      </Card>
    </Screen>
  );
}
