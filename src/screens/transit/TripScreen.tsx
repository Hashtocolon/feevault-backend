import React from 'react';
import {
  Button,
  Card,
  Column,
  Eyebrow,
  Figure,
  Grid,
  Heading,
  Hero,
  ListItem,
  LoadState,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  Strong,
  Title,
} from '../../components';
import {getSession, trips, useApiData} from '../../api';
import {go} from '../../navigation/navigation';
import {label, statusTone} from '../../utils/format';

const time = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export function TripScreen() {
  const tripId = getSession().tripId;
  const {data, error, loading, reload} = useApiData(
    tripId ? async () => (await trips.liveStatus(tripId)).data : null,
  );

  if (!tripId) {
    return (
      <Screen>
        <Title>No active trip</Title>
        <Notice>
          Accept an offer, or open Home to load the trip assigned to you.
        </Notice>
        <Button label="Go to Home" variant="soft" onPress={() => go('home')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row>
        {data ? (
          <Pill
            label={`● ${label(data.tripStatus)}`}
            tone={statusTone(data.tripStatus)}
          />
        ) : null}
        <Pill label={`Trip ${tripId}`} tone="info" />
      </Row>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? (
        <>
          <Hero>
            <Eyebrow>LIVE TRIP STATUS</Eyebrow>
            <Title light>{`${data.progressPercent}% complete`}</Title>
            <Muted light>
              {`${data.currentLocationName ?? 'Location updating'} · ETA ${time(
                data.estimatedArrivalTimestamp,
              )}`}
            </Muted>
          </Hero>
          {data.compartments.map(c => (
            <Card key={c.compartmentNumber}>
              <Row>
                <Strong>{`${c.zoneName} · temperature`}</Strong>
                <Pill
                  label={label(c.tempStatus)}
                  tone={statusTone(c.tempStatus)}
                />
              </Row>
              <Grid>
                <Column>
                  <Muted>Now</Muted>
                  <Figure>{`${c.currentTempCelsius}°C`}</Figure>
                  <Muted>{`Target ${c.targetTempCelsius}°C`}</Muted>
                </Column>
                <Column>
                  <Muted>IoT signal</Muted>
                  <Strong>{label(c.iotSignalStatus)}</Strong>
                  <Muted>{`Door ${label(c.doorStatus).toLowerCase()}`}</Muted>
                </Column>
              </Grid>
            </Card>
          ))}
          {data.ewayBill ? (
            <Card>
              <Row>
                <Strong>{`E-way bill ${data.ewayBill.ewbNumber}`}</Strong>
                <Pill
                  label={label(data.ewayBill.status)}
                  tone={data.ewayBill.extensionAlert ? 'warn' : 'ok'}
                />
              </Row>
              <Muted>{`${data.ewayBill.hoursRemaining} hours left`}</Muted>
            </Card>
          ) : null}
          <Card>
            <Heading>Trip milestones</Heading>
            {data.milestones.map(m => (
              <ListItem
                icon={m.status === 'COMPLETED' ? 'check' : 'target'}
                key={m.step}
                status={label(m.status)}
                title={m.label}
                tone={statusTone(m.status)}
              />
            ))}
          </Card>
        </>
      ) : null}
      <Card>
        <Row>
          <Heading>Truck on map</Heading>
          <Pill label="GPS view" tone="info" />
        </Row>
        <Button
          label="Open geographical map"
          next
          variant="soft"
          onPress={() => go('map')}
        />
      </Card>
      <Grid>
        <Button
          icon="thermometer"
          label="Temperature log"
          stacked
          variant="soft"
          onPress={() => go('temperature')}
        />
        <Button
          icon="plus"
          label="Milestone"
          stacked
          variant="soft"
          onPress={() => go('milestone')}
        />
        <Button
          icon="door"
          label="Door event"
          stacked
          variant="soft"
          onPress={() => go('doorlog')}
        />
        <Button
          icon="sos"
          label="SOS / incident"
          stacked
          variant="danger"
          onPress={() => go('emergency')}
        />
      </Grid>
      <Button
        label="Reached destination"
        next
        onPress={() => go('deliveryArrival')}
      />
    </Screen>
  );
}
