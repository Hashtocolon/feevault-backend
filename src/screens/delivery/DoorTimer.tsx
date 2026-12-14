import React, {useEffect, useState} from 'react';
import {Button, Figure, Pill, Row} from '../../components';
import {formatSeconds} from '../../hooks/useCountdown';
import {useField} from '../../state/formStore';

export function DoorTimer() {
  const [openedAt, setOpenedAt] = useField<number | null>(
    'delivery_door_opened_at',
    null,
  );
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (openedAt === null) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [openedAt]);

  const start = () => {
    const time = Date.now();
    setNow(time);
    setOpenedAt(time);
  };

  const seconds =
    openedAt === null ? 0 : Math.max(0, Math.floor((now - openedAt) / 1000));

  return (
    <>
      <Row>
        <Figure>{formatSeconds(seconds)}</Figure>
        <Pill
          label={openedAt === null ? 'Door closed' : 'Door open'}
          tone="warn"
        />
      </Row>
      <Button
        disabled={openedAt !== null}
        label="Start door-open timer"
        onPress={start}
        variant="soft"
      />
    </>
  );
}
