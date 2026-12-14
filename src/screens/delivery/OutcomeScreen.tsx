import React from 'react';
import {Button, Screen, Subtitle, Title} from '../../components';
import type {IconName} from '../../components';
import {activeTripId, delivery, useSubmit} from '../../api';
import type {DeliveryOutcome} from '../../api';
import {go} from '../../navigation/navigation';
import type {ScreenId} from '../../navigation/routes';
import {setField} from '../../state/formStore';

const outcomes: {
  value: DeliveryOutcome;
  label: string;
  screen: ScreenId;
  icon?: IconName;
  variant: 'soft' | 'danger' | 'outline';
}[] = [
  {
    value: 'FULL_ACCEPTANCE',
    label: 'Full acceptance',
    screen: 'pod',
    icon: 'check',
    variant: 'soft',
  },
  {
    value: 'PARTIAL_ACCEPTANCE',
    label: 'Partial acceptance / shortage',
    screen: 'partial',
    icon: 'half',
    variant: 'soft',
  },
  {
    value: 'EXCURSION_CLAIM',
    label: 'Accept with temperature excursion claim',
    screen: 'claim',
    icon: 'warning',
    variant: 'soft',
  },
  {
    value: 'FULL_REJECTION',
    label: 'Full rejection',
    screen: 'rejection',
    icon: 'close',
    variant: 'danger',
  },
  {
    value: 'FAILED_DELIVERY',
    label: 'Receiver absent / refuses OTP / dock closed',
    screen: 'failed',
    variant: 'outline',
  },
];

export function OutcomeScreen() {
  const {busy, run} = useSubmit();

  // The choice is logged at once, so it survives an app crash mid-flow.
  const choose = (outcome: (typeof outcomes)[number]) =>
    run(async () => {
      await delivery.outcome(activeTripId(), outcome.value);
      setField('deliveryOutcome', outcome.value);
      go(outcome.screen);
    });

  return (
    <Screen>
      <Title>What is the receiver outcome?</Title>
      <Subtitle>Select the outcome the receiver confirmed.</Subtitle>
      {outcomes.map(outcome => (
        <Button
          busy={busy}
          icon={outcome.icon}
          key={outcome.value}
          label={outcome.label}
          variant={outcome.variant}
          onPress={() => choose(outcome)}
        />
      ))}
    </Screen>
  );
}
