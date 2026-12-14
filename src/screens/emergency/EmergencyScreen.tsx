import React from 'react';
import {
  Button,
  Card,
  Muted,
  Notice,
  Screen,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {go} from '../../navigation/navigation';

export function EmergencyScreen() {
  return (
    <Screen>
      <Title>Emergency assistance</Title>
      <Subtitle>
        Choose the incident type. The app attaches trip ID, current location and
        driver contact where permissions allow.
      </Subtitle>
      <Card>
        <Button
          icon="snowflake"
          label="Reefer / cooling failure"
          variant="danger"
          onPress={() => go('incidentReefer')}
        />
        <Button
          icon="truck"
          label="Vehicle breakdown"
          variant="danger"
          onPress={() => go('incidentVehicle')}
        />
        <Button
          icon="warning"
          label="Accident"
          variant="danger"
          onPress={() => go('incidentAccident')}
        />
        <Button
          icon="lock"
          label="Theft / hijack — silent alert"
          variant="danger"
          onPress={() => go('incidentTheft')}
        />
        <Button
          icon="medical"
          label="Medical emergency"
          variant="danger"
          onPress={() => go('incidentMedical')}
        />
      </Card>
      <Notice tone="bad">
        For immediate life-threatening danger, use local emergency services.
        This prototype does not place calls or transmit a real SOS.
      </Notice>
      <Card>
        <Strong>Operations desk</Strong>
        <Muted>
          Emergency ticket, response owner, call attempts, ETA, rescue vehicle
          and resolution status should be tracked by backend.
        </Muted>
      </Card>
    </Screen>
  );
}
