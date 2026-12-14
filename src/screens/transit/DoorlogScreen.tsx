import React from 'react';
import {
  Button,
  Card,
  Grid,
  LoadState,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {getSession, trips, useApiData} from '../../api';
import {go} from '../../navigation/navigation';
import {label, statusTone} from '../../utils/format';

/**
 * The API has no separate door-event endpoint. Door open and close times are
 * sent with loading (API 18.1) and delivery arrival (API 23.1); live door
 * status comes from the IoT sensor in the trip live status (API 20.1).
 */
export function DoorlogScreen() {
  const tripId = getSession().tripId;
  const {data, error, loading, reload} = useApiData(
    tripId ? async () => (await trips.liveStatus(tripId)).data : null,
  );

  return (
    <Screen>
      <Title>Door status & log</Title>
      <Subtitle>
        Live door sensor status for each compartment. Door open and close times
        are recorded with loading at pickup and with arrival at delivery.
      </Subtitle>
      {!tripId ? (
        <Notice>
          No active trip. Open Home to load your trip, or accept an offer first.
        </Notice>
      ) : (
        <>
          <LoadState error={error} loading={loading && !data} onRetry={reload} />
          {data?.compartments.map(c => (
            <Card key={c.compartmentNumber}>
              <Row>
                <Strong>{c.zoneName}</Strong>
                <Pill
                  label={`Door ${label(c.doorStatus)}`}
                  tone={c.doorStatus === 'CLOSED' ? 'ok' : 'warn'}
                />
              </Row>
              <Muted>
                {`${c.currentTempCelsius}°C (target ${c.targetTempCelsius}°C) · IoT ${label(
                  c.iotSignalStatus,
                )}`}
              </Muted>
              <Pill label={label(c.tempStatus)} tone={statusTone(c.tempStatus)} />
            </Card>
          ))}
          {data ? (
            <Button label="Refresh status" variant="outline" onPress={reload} />
          ) : null}
        </>
      )}
      <Grid>
        <Button
          icon="door"
          label="Log loading doors"
          variant="soft"
          onPress={() => go('loading')}
        />
        <Button
          icon="door"
          label="Log delivery doors"
          variant="soft"
          onPress={() => go('deliveryArrival')}
        />
      </Grid>
    </Screen>
  );
}
