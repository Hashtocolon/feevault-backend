import React from 'react';
import {
  Button,
  Card,
  Muted,
  Pill,
  Row,
  Screen,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  check,
  field,
  goToStep,
  onboarding,
  useSubmit,
  withCountryCode,
} from '../../api';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';

export function FleetlinkScreen() {
  const {busy, run} = useSubmit();
  const [linkStatus, setLinkStatus] = useField('linkStatus', '');

  const submit = () =>
    run(async () => {
      const fleetCode = field.text('fleetCode').toUpperCase();
      const ownerMobile = field.text('ownerMobileNumber');
      check(
        fleetCode || ownerMobile,
        'Enter the fleet code or the fleet owner mobile number',
      );
      check(
        !ownerMobile || /^\d{10}$/.test(ownerMobile),
        'Enter the 10-digit fleet owner mobile number',
      );
      const {data, message} = await onboarding.linkFleet(
        fleetCode
          ? {fleetCode}
          : {ownerMobileNumber: withCountryCode(ownerMobile)},
      );
      setLinkStatus(data?.linkStatus ?? 'PENDING_APPROVAL');
      toast(message || 'Link request sent to the fleet owner');
      goToStep(data?.nextStep, 'profile');
    });

  return (
    <Screen>
      <Title>Connect to a fleet</Title>
      <Subtitle>
        Enter the fleet code from your fleet owner, or the owner's mobile
        number.
      </Subtitle>
      <TextField
        name="fleetCode"
        label="Fleet code"
        placeholder="FLT-RAMESH-88"
      />
      <TextField
        name="ownerMobileNumber"
        label="Or fleet owner mobile number"
        keyboardType="number-pad"
        maxLength={10}
      />
      <Card>
        <Row>
          <Strong>Fleet relationship</Strong>
          <Pill
            label={linkStatus ? 'Awaiting approval' : 'Not linked'}
            tone="warn"
          />
        </Row>
        <Muted>
          The fleet owner approves your request before you can take their trips.
        </Muted>
      </Card>
      <Button busy={busy} label="Send link request" next onPress={submit} />
    </Screen>
  );
}
