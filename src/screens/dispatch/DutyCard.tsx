import React from 'react';
import {Button, Eyebrow, Hero, Muted, Pill, Row, Title} from '../../components';
import {check, currentPosition, home, useSubmit} from '../../api';
import {toast} from '../../state/toastStore';

type DutyCardProps = {
  online: boolean;
  /** Called with the new state after the server accepts the change. */
  onChange: (online: boolean) => void;
};

export function DutyCard({online, onChange}: DutyCardProps) {
  const {busy, run} = useSubmit();

  const toggle = () =>
    run(async () => {
      if (online) {
        const {message} = await home.setDuty({isDutyOnline: false});
        onChange(false);
        toast(message || 'You are offline');
        return;
      }
      const position = await currentPosition();
      check(position, 'Turn on location and allow it for Zoop to go online.');
      const {data, message} = await home.setDuty({
        isDutyOnline: true,
        latitude: position.latitude,
        longitude: position.longitude,
      });
      onChange(true);
      toast(
        message ||
          (data?.currentLocationName
            ? `Online at ${data.currentLocationName}`
            : 'You are online'),
      );
    });

  return (
    <Hero>
      <Row>
        <Eyebrow>DUTY STATUS</Eyebrow>
        <Pill label={online ? 'ONLINE' : 'OFFLINE'} tone="lime" />
      </Row>
      <Title light>
        {online ? 'You are online and discoverable' : 'You are offline'}
      </Title>
      <Muted light>
        Go online to receive eligible FTL trip offers. Location is shared only
        while you are online or on a trip.
      </Muted>
      <Button
        busy={busy}
        label={online ? 'Go offline' : 'Go online'}
        onPress={toggle}
      />
    </Hero>
  );
}
