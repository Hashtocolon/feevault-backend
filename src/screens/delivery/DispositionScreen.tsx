import React from 'react';
import {
  Button,
  Card,
  Eyebrow,
  Hero,
  LoadState,
  Muted,
  Notice,
  Screen,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  currentPosition,
  delivery,
  field,
  getSession,
  useApiData,
  useSubmit,
} from '../../api';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';
import {label, shortDate} from '../../utils/format';

/** What Ops wants done with rejected or undelivered cargo. */
export function DispositionScreen() {
  const tripId = getSession().tripId;
  const {data, error, loading, reload} = useApiData(
    tripId ? async () => (await delivery.disposition(tripId)).data : null,
  );
  const {busy, run} = useSubmit();

  const acknowledge = () =>
    run(async () => {
      if (!tripId || !data) {
        return;
      }
      const position = await currentPosition();
      const {message} = await delivery.acknowledgeDisposition(tripId, {
        opsTicketRef: data.opsDispositionTicketId,
        dispositionInstruction: data.dispositionInstruction,
        driverAcknowledged: true,
        acknowledgementTimestamp: new Date().toISOString(),
        opsAgentName: data.opsAgentName,
        dispositionDeadlineTimestamp: data.dispositionDeadlineTimestamp,
        driverCurrentLatitude: position?.latitude,
        driverCurrentLongitude: position?.longitude,
        driverNote: field.text('dispositionDriverNote') || undefined,
      });
      toast(message || 'Instruction acknowledged');
      go('trip');
    });

  return (
    <Screen>
      <Title>Ops instruction</Title>
      <Subtitle>
        Keep the reefer running while Ops decides what to do with the cargo.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? (
        <>
          <Hero>
            <Eyebrow>{data.opsDispositionTicketId}</Eyebrow>
            <Title light>{label(data.dispositionInstruction)}</Title>
            {data.dispositionInstructionNote ? (
              <Muted light>{data.dispositionInstructionNote}</Muted>
            ) : null}
          </Hero>
          {data.coldStoreAddress ? (
            <Card>
              <Strong>Cold store</Strong>
              <Muted>{data.coldStoreAddress}</Muted>
              {data.coldStoreContactNumber ? (
                <Muted>{data.coldStoreContactNumber}</Muted>
              ) : null}
            </Card>
          ) : null}
          {data.dispositionDeadlineTimestamp ? (
            <Notice tone="warn">
              {data.dispositionDeadlineNote ??
                `Deadline: ${shortDate(data.dispositionDeadlineTimestamp)}`}
            </Notice>
          ) : null}
          <TextField
            name="dispositionDriverNote"
            label="Your note"
            placeholder="Proceeding now. ETA 45 minutes."
          />
          <Button
            busy={busy}
            label="I acknowledge"
            next
            onPress={acknowledge}
          />
        </>
      ) : null}
      {!data && !loading ? (
        <Button label="Check again" variant="soft" onPress={reload} />
      ) : null}
    </Screen>
  );
}
