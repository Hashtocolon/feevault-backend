import React from 'react';
import {
  Card,
  ListItem,
  LoadState,
  Muted,
  Screen,
  Subtitle,
  Title,
} from '../../components';
import type {IconName} from '../../components/Icon';
import {finance, home, useApiData} from '../../api';
import type {Tone} from '../../theme';
import {inr, label, shortDate, statusTone} from '../../utils/format';
import {monthKey} from '../finance/month';

type Item = {
  key: string;
  icon: IconName;
  title: string;
  subtitle: string;
  status: string;
  tone: Tone;
};

/**
 * The API has no notification feed, so this screen builds one from the
 * dashboard (API 9.1: active trip, compliance alerts) and this month's
 * payouts (API 36.1).
 */
async function loadItems(): Promise<Item[]> {
  const [{data: dashboard}, payouts] = await Promise.all([
    home.dashboard(),
    finance.statements(monthKey()).catch(() => null),
  ]);
  const items: Item[] = [];

  const trip = dashboard.activeTrip;
  if (trip) {
    items.push({
      key: `trip-${trip.tripId}`,
      icon: 'truck',
      title: `Active trip ${trip.tripId}`,
      subtitle: label(trip.tripStatus ?? 'IN_PROGRESS'),
      status: 'Dispatch',
      tone: 'info',
    });
  }

  dashboard.complianceAlerts.forEach(alert => {
    items.push({
      key: `doc-${alert.documentType}`,
      icon: 'file',
      title: `${alert.title} · ${label(alert.status)}`,
      subtitle: `Expires ${shortDate(alert.expiryDate)} · ${
        alert.daysRemaining
      } days left`,
      status: 'Compliance',
      tone: statusTone(alert.status),
    });
  });

  payouts?.data.settlements.forEach(s => {
    items.push({
      key: `pay-${s.settlementId}`,
      icon: 'rupee',
      title: `Payout ${label(s.payoutStatus).toLowerCase()} · ${inr(
        s.netAmountInr,
      )}`,
      subtitle: `Trip ${s.tripId} · ${shortDate(s.completedDate)}`,
      status: 'Finance',
      tone: statusTone(s.payoutStatus),
    });
  });

  return items;
}

export function NotificationsScreen() {
  const {data, error, loading, reload} = useApiData(loadItems);

  return (
    <Screen>
      <Title>Notifications</Title>
      <Subtitle>
        Your active trip, document expiry and this month's payout updates.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? (
        <Card>
          {data.length ? (
            data.map(({key, ...item}) => <ListItem key={key} {...item} />)
          ) : (
            <Muted>No updates right now.</Muted>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}
