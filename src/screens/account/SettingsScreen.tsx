import React, {useEffect} from 'react';
import {
  Button,
  Card,
  CheckField,
  Grid,
  Heading,
  LoadState,
  Muted,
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
  auth,
  check,
  field,
  useApiData,
  useSubmit,
  withCountryCode,
} from '../../api';
import type {Consents} from '../../api';
import {go, signOut} from '../../navigation/navigation';
import {setField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {MoreLinks} from './MoreLinks';

const consents: [keyof Consents, string][] = [
  ['locationWhileOnline', 'Use my location while I am online'],
  ['backgroundLocationDuringTrip', 'Track my location during a trip'],
  ['pushNotifications', 'Send me push notifications'],
  ['whatsappUpdates', 'Send me WhatsApp updates'],
];

const languages = [
  {label: 'English', value: 'en'},
  {label: 'हिन्दी', value: 'hi'},
  {label: 'ಕನ್ನಡ', value: 'kn'},
  {label: 'தமிழ்', value: 'ta'},
  {label: 'తెలుగు', value: 'te'},
  {label: 'मराठी', value: 'mr'},
];

export function SettingsScreen() {
  const {data, error, loading, reload} = useApiData(
    async () => (await account.profile()).data,
  );
  const privacy = useSubmit();
  const preferences = useSubmit();
  const logout = useSubmit();

  // Fill the form with the saved values once they arrive.
  useEffect(() => {
    if (!data) {
      return;
    }
    consents.forEach(([name]) =>
      setField(name, data.dpdpConsents?.[name] ?? false),
    );
    setField('preferredLanguage', data.profile.preferredLanguage ?? 'en');
    setField('emergencyContactName', data.emergencyContact?.contactName ?? '');
    setField(
      'emergencyContactRelationship',
      data.emergencyContact?.relationship ?? '',
    );
    setField(
      'emergencyContactPhone',
      data.emergencyContact?.contactPhone.replace(/^\+91/, '') ?? '',
    );
  }, [data]);

  const savePrivacy = () =>
    privacy.run(async () => {
      const body = Object.fromEntries(
        consents.map(([name]) => [name, field.bool(name)]),
      );
      const {message} = await account.updateConsent(body);
      toast(message || 'Privacy choices saved');
    });

  const savePreferences = () =>
    preferences.run(async () => {
      const phone = field.text('emergencyContactPhone');
      check(!phone || /^\d{10}$/.test(phone), 'Enter a 10-digit phone number');
      const {message} = await account.updatePreferences({
        preferredLanguage: field.text('preferredLanguage') || undefined,
        emergencyContactName: field.text('emergencyContactName') || undefined,
        emergencyContactRelationship:
          field.text('emergencyContactRelationship') || undefined,
        emergencyContactPhone: phone ? withCountryCode(phone) : undefined,
      });
      toast(message || 'Preferences saved');
    });

  // Sign out on the phone even if the server cannot be reached.
  const leave = () =>
    logout.run(async () => {
      try {
        await auth.logout();
      } finally {
        signOut();
      }
    });

  const profile = data?.profile;

  return (
    <Screen>
      <Title>Profile & settings</Title>
      <Subtitle>Your account, privacy choices and preferences.</Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {profile ? (
        <Card>
          <Row>
            <Strong>{profile.fullName}</Strong>
            <Pill label={profile.partnerRoleLabel ?? 'Partner'} tone="ok" />
          </Row>
          <Muted>
            {profile.mobileNumber}
            {data?.linkedFleet ? ` · ${data.linkedFleet.fleetName}` : ''}
          </Muted>
        </Card>
      ) : null}
      {data ? (
        <>
          <Card>
            <Heading>Privacy & permissions</Heading>
            {consents.map(([name, text]) => (
              <CheckField key={name} name={name} label={text} />
            ))}
            <Button
              busy={privacy.busy}
              label="Save privacy choices"
              variant="soft"
              onPress={savePrivacy}
            />
          </Card>
          <Card>
            <Heading>Preferences</Heading>
            <SelectField
              name="preferredLanguage"
              label="App language"
              options={languages}
            />
            <TextField name="emergencyContactName" label="Emergency contact" />
            <Grid>
              <TextField
                name="emergencyContactRelationship"
                label="Relationship"
                placeholder="Spouse"
              />
              <TextField
                name="emergencyContactPhone"
                label="Phone"
                keyboardType="number-pad"
                maxLength={10}
              />
            </Grid>
            <Button
              busy={preferences.busy}
              label="Save preferences"
              variant="soft"
              onPress={savePreferences}
            />
          </Card>
        </>
      ) : null}
      <MoreLinks />
      <Button
        label="Offline & sync settings"
        variant="outline"
        onPress={() => go('offline')}
      />
      <Button
        busy={logout.busy}
        label="Sign out"
        variant="danger"
        onPress={leave}
      />
    </Screen>
  );
}
