import React from 'react';
import {Linking} from 'react-native';
import {
  Button,
  Card,
  LoadState,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  SelectField,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  account,
  check,
  field,
  getSession,
  useApiData,
  useSubmit,
} from '../../api';

const categories = [
  'Trip / dispatch',
  'Vehicle / reefer',
  'Delivery exception',
  'Payment / payout',
  'Document verification',
  'App / technical',
];

async function open(url: string, what: string) {
  check(await Linking.canOpenURL(url), `This phone cannot open ${what}.`);
  await Linking.openURL(url);
}

export function SupportScreen() {
  const {busy, run} = useSubmit();
  // API 40.1 returns the ops desk, highway SOS and support email.
  const {data, error, loading, reload} = useApiData(
    async () => (await account.profile()).data,
  );
  const support = data?.support;
  const tripId = getSession().tripId;

  const call = (phone: string | undefined) =>
    run(async () => {
      check(phone, 'The support number is not available yet.');
      await open(`tel:${phone}`, 'the phone dialer');
    });

  const email = () =>
    run(async () => {
      check(support?.supportEmail, 'The support email is not available yet.');
      const category = field.text('support_category');
      const details = field.text('support_description');
      check(category, 'Choose an issue category');
      check(details, 'Describe the issue');
      const trip = field.text('support_trip_id') || tripId || '—';
      const subject = `[${category}] Trip ${trip}`;
      const body = [
        `Category: ${category}`,
        `Trip ID: ${trip}`,
        `Driver: ${data?.profile.fullName ?? ''} (${data?.profile.mobileNumber ?? ''})`,
        '',
        details,
      ].join('\n');
      await open(
        `mailto:${support.supportEmail}?subject=${encodeURIComponent(
          subject,
        )}&body=${encodeURIComponent(body)}`,
        'an email app',
      );
    });

  return (
    <Screen>
      <Title>Support & assistance</Title>
      <Subtitle>
        Contact operations for trip, vehicle, document, payout or delivery
        issues.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      <Card>
        <Row>
          <Strong>24/7 Operations desk</Strong>
          <Pill label="Available" tone="ok" />
        </Row>
        <Muted>{support?.opsDeskPhone ?? 'Loading number…'}</Muted>
        <Button
          busy={busy}
          label="Call operations"
          variant="soft"
          onPress={() => call(support?.opsDeskPhone)}
        />
      </Card>
      <Card>
        <Row>
          <Strong>Highway emergency SOS line</Strong>
          <Pill label="Emergency" tone="bad" />
        </Row>
        <Muted>{support?.emergencyHighwaySosPhone ?? 'Loading number…'}</Muted>
        <Button
          busy={busy}
          label="Call SOS line"
          variant="soft"
          onPress={() => call(support?.emergencyHighwaySosPhone)}
        />
      </Card>
      <SelectField
        name="support_category"
        label="Issue category *"
        options={categories}
      />
      <TextField
        name="support_trip_id"
        label="Trip ID (if applicable)"
        placeholder={tripId ?? undefined}
      />
      <TextField name="support_description" label="Issue details *" multiline />
      <Notice>
        {`This opens your email app with the details filled in, addressed to ${
          support?.supportEmail ?? 'driver support'
        }. Attach photos there if needed.`}
      </Notice>
      <Button busy={busy} label="Email support" onPress={email} />
    </Screen>
  );
}
