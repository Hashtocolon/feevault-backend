import React from 'react';
import {
  Button,
  Card,
  Eyebrow,
  Heading,
  Hero,
  ListItem,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  Subtitle,
  Title,
} from '../../components';
import {toast} from '../../state/toastStore';

export function OfflineScreen() {
  return (
    <Screen>
      <Title>Sync & offline queue</Title>
      <Subtitle>
        The driver must be able to capture trip milestones, GPS, manual
        temperatures and photos when connectivity is unavailable.
      </Subtitle>
      <Hero>
        <Row>
          <Eyebrow>DEVICE SYNC STATUS</Eyebrow>
          <Pill label="Offline capable" tone="lime" />
        </Row>
        <Title light>3 events pending</Title>
        <Muted light>Last successful sync: 12 Nov 2026 · 10:42</Muted>
      </Hero>
      <Card>
        <Heading>Pending upload queue</Heading>
        <ListItem
          title="Manual temperature reading"
          subtitle="Device time 11:00 · awaiting sync"
          status="Queued"
          tone="warn"
        />
        <ListItem
          title="Checkpoint milestone"
          subtitle="Device time 11:12 · awaiting sync"
          status="Queued"
          tone="warn"
        />
        <ListItem
          title="Photo evidence"
          subtitle="2 files · awaiting upload"
          status="Queued"
          tone="warn"
        />
      </Card>
      <Notice tone="warn">
        OTP cannot be verified offline. Use signature + photo fallback and
        verify later. Store device timestamp, server timestamp, device
        clock-change flag, sync attempts and conflict resolution state. Enforce
        file queue limits.
      </Notice>
      <Button
        label="Retry sync"
        onPress={() => toast('Demo: sync retry started')}
      />
    </Screen>
  );
}
