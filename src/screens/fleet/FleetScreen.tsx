import React from 'react';
import {
  Button,
  Card,
  Grid,
  Heading,
  ListItem,
  LoadState,
  Row,
  Screen,
  Stat,
  Subtitle,
  Title,
} from '../../components';
import {fleet, useApiData} from '../../api';
import {go} from '../../navigation/navigation';
import {label, statusTone} from '../../utils/format';

export function FleetScreen() {
  const {data, error, loading, reload} = useApiData(
    async () => (await fleet.overview()).data,
  );
  const summary = data?.summary;

  return (
    <Screen>
      <Title>{data?.fleetName ?? 'Fleet workbench'}</Title>
      <Subtitle>
        {data
          ? `Fleet code ${data.fleetCode} · share it with your drivers`
          : 'Your vehicles, drivers and trip assignments.'}
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {summary ? (
        <Grid>
          <Stat label="Total vehicles" value={String(summary.totalVehicles)} />
          <Stat label="Available" value={String(summary.availableVehicles)} />
          <Stat label="On trip" value={String(summary.inTransitVehicles)} />
          <Stat
            label="In service"
            value={String(summary.maintenanceHoldVehicles)}
          />
        </Grid>
      ) : null}
      <Card>
        <Row>
          <Heading>Vehicle roster</Heading>
          <Button
            icon="plus"
            label="Add"
            variant="soft"
            small
            onPress={() => go('addVehicle')}
          />
        </Row>
        {data?.vehicles.map(item => (
          <ListItem
            key={item.vehicleId}
            title={`${item.registrationNumber}${
              item.vehicleClassLabel ? ` · ${item.vehicleClassLabel}` : ''
            }`}
            subtitle={item.currentDriver?.name ?? 'Driver not assigned'}
            status={label(item.status)}
            tone={statusTone(item.status)}
          />
        ))}
      </Card>
      <Card>
        <Row>
          <Heading>Driver roster</Heading>
          <Button
            icon="plus"
            label="Invite"
            variant="soft"
            small
            onPress={() => go('inviteDriver')}
          />
        </Row>
        {data?.drivers.map(driver => (
          <ListItem
            key={driver.driverId}
            title={driver.name}
            subtitle={driver.assignedVehicleNumber ?? 'No vehicle'}
            status={driver.isOnline ? 'Online' : label(driver.kycStatus)}
            tone={driver.isOnline ? 'ok' : statusTone(driver.kycStatus)}
          />
        ))}
      </Card>
      <Button
        label="Assign driver to vehicle / trip"
        next
        onPress={() => go('assignDriver')}
      />
    </Screen>
  );
}
