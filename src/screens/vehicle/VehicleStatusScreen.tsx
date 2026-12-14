import React from 'react';
import {
  Button,
  Card,
  Eyebrow,
  Heading,
  Hero,
  ListItem,
  LoadState,
  Muted,
  Row,
  Screen,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {useApiData, vehicle} from '../../api';
import {go} from '../../navigation/navigation';
import {inr, label, shortDate, statusTone} from '../../utils/format';

export function VehicleStatusScreen() {
  const {data, error, loading, reload} = useApiData(
    async () => (await vehicle.details()).data,
  );
  const truck = data?.vehicle;
  const reefer = data?.reeferUnit;
  const tracker = data?.telematicsHealth?.primaryHardwareTracker;
  const service = data?.maintenance;

  return (
    <Screen>
      <Title>Vehicle & reefer health</Title>
      <Subtitle>Your vehicle, reefer unit and tracker at a glance.</Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {truck ? (
        <>
          <Hero>
            <Eyebrow>ASSIGNED VEHICLE</Eyebrow>
            <Title light>{truck.registrationNumber}</Title>
            <Muted light>
              {[
                truck.vehicleClassLabel,
                truck.payloadCapacityKg
                  ? `${truck.payloadCapacityKg.toLocaleString(
                      'en-IN',
                    )} kg payload`
                  : undefined,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Muted>
          </Hero>
          <Card>
            <Heading>Health</Heading>
            {reefer ? (
              <ListItem
                icon="snowflake"
                title={`${reefer.brand} ${reefer.model}`}
                subtitle={`${reefer.minTempCapabilityCelsius}°C to ${reefer.maxTempCapabilityCelsius}°C`}
                status={
                  reefer.calibration
                    ? `Calibrated to ${shortDate(
                        reefer.calibration.validUntil,
                      )}`
                    : undefined
                }
                tone={statusTone(reefer.calibration?.status)}
              />
            ) : null}
            {tracker ? (
              <ListItem
                icon="target"
                title="IoT tracker"
                subtitle={`Battery ${tracker.batteryPercentage}%`}
                status={label(tracker.connectionStatus)}
                tone={statusTone(tracker.connectionStatus)}
              />
            ) : null}
            {service ? (
              <ListItem
                icon="truck"
                title="Maintenance"
                subtitle={
                  service.kmRemainingToService !== undefined
                    ? `Service due in ${service.kmRemainingToService.toLocaleString(
                        'en-IN',
                      )} km`
                    : undefined
                }
                status={label(service.status)}
                tone={statusTone(service.status)}
              />
            ) : null}
          </Card>
          {truck.fastag ? (
            <Card>
              <Row>
                <Strong>FASTag balance</Strong>
                <Strong>{inr(truck.fastag.balanceInr)}</Strong>
              </Row>
              {truck.fastag.isLowBalance ? (
                <Muted>Balance is low. Recharge before your next trip.</Muted>
              ) : null}
            </Card>
          ) : null}
        </>
      ) : null}
      <Button
        label="Open compliance calendar"
        next
        onPress={() => go('compliance')}
      />
    </Screen>
  );
}
