import React from 'react';
import {
  Button,
  Card,
  Eyebrow,
  Hero,
  ListItem,
  LoadState,
  Muted,
  Notice,
  Screen,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import type {IconName} from '../../components';
import {onboarding, useApiData} from '../../api';
import type {VerificationStatus} from '../../api';
import {enterApp, go} from '../../navigation/navigation';
import type {ScreenId} from '../../navigation/routes';
import {label, statusTone} from '../../utils/format';

type CheckKey = keyof VerificationStatus['checklist'];

const checks: {key: CheckKey; icon: IconName; title: string}[] = [
  {key: 'personalKyc', icon: 'idCard', title: 'Personal KYC & driving licence'},
  {key: 'vehicleKyc', icon: 'truck', title: 'Vehicle RC, fitness & permit'},
  {key: 'hygieneReefer', icon: 'snowflake', title: 'Hygiene & reefer unit'},
  {key: 'bankPennyDrop', icon: 'bank', title: 'Bank account'},
  {key: 'backgroundCheck', icon: 'shield', title: 'Background verification'},
];

/** Backend fixScreen ids and the app screen that fixes each. */
const fixScreens: Record<string, ScreenId> = {
  's-kyc': 'profile',
  's-vehicleKyc': 'vehicle',
  's-hygiene': 'hygiene',
  's-bank': 'bank',
  's-background': 'background',
  's-linkFleet': 'fleetlink',
};

export function ReviewScreen() {
  const {data, error, loading, reload} = useApiData(async () => {
    const {data: status} = await onboarding.verificationStatus();
    return status;
  });

  return (
    <Screen>
      <Title>Partner verification</Title>
      <Subtitle>
        Your details are reviewed before trip offers are switched on.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? (
        <>
          <Hero>
            <Eyebrow>APPLICATION STATUS</Eyebrow>
            <Title light>{label(data.overallStatus)}</Title>
            {data.adminMessage ? (
              <Muted light>{data.adminMessage}</Muted>
            ) : null}
          </Hero>
          <Card>
            {checks.map(({key, icon, title}) => {
              const status = data.checklist[key];
              return (
                <ListItem
                  icon={icon}
                  key={key}
                  status={status ? label(status) : 'Not needed'}
                  title={title}
                  tone={statusTone(status)}
                />
              );
            })}
          </Card>
          {data.rejectedSections.map(section => (
            <Card key={`${section.section}-${section.title}`}>
              <Strong>{section.title}</Strong>
              <Muted>{section.adminRemarks}</Muted>
              {fixScreens[section.fixScreen] ? (
                <Button
                  label="Fix and upload again"
                  variant="soft"
                  onPress={() => go(fixScreens[section.fixScreen])}
                />
              ) : null}
            </Card>
          ))}
          {data.supportPhone ? (
            <Notice>{`Need help? Call ${data.supportPhone}`}</Notice>
          ) : null}
          {data.canGoOnline ? (
            <Button label="Go to dashboard" next onPress={enterApp} />
          ) : (
            <Button
              busy={loading}
              label="Refresh status"
              variant="soft"
              onPress={reload}
            />
          )}
        </>
      ) : null}
    </Screen>
  );
}
