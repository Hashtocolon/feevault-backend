import React from 'react';
import {
  Button,
  Card,
  DateField,
  FileField,
  LoadState,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {check, field, useApiData, useSubmit, vehicle} from '../../api';
import type {ComplianceDocument} from '../../api';
import {setField, useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {shortDate, statusTone} from '../../utils/format';

function RenewForm({
  document,
  onDone,
}: {
  document: ComplianceDocument;
  onDone: () => void;
}) {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      check(
        field.text('renewCertificateNumber'),
        'Enter the new certificate number',
      );
      check(field.date('renewExpiryDate'), 'Choose the new expiry date');
      check(field.file('renewDocumentFile'), 'Add the renewed document');
      const {message} = await vehicle.renewDocument({
        documentCode: document.documentCode,
        certificateNumber: field.text('renewCertificateNumber'),
        newExpiryDate: field.date('renewExpiryDate'),
        documentFile: field.file('renewDocumentFile'),
      });
      toast(message || 'Renewed document uploaded for review');
      setField('renewDocumentCode', '');
      onDone();
    });

  return (
    <Card>
      <Strong>{`Renew: ${document.documentName}`}</Strong>
      <TextField
        name="renewCertificateNumber"
        label="New certificate number *"
      />
      <DateField name="renewExpiryDate" label="New expiry date *" />
      <FileField name="renewDocumentFile" label="Renewed document *" />
      <Button busy={busy} label="Upload renewal" onPress={submit} />
      <Button
        label="Cancel"
        variant="outline"
        onPress={() => setField('renewDocumentCode', '')}
      />
    </Card>
  );
}

export function ComplianceScreen() {
  const {data, error, loading, reload} = useApiData(
    async () => (await vehicle.complianceCalendar()).data,
  );
  const [renewing, setRenewing] = useField('renewDocumentCode', '');
  const chosen = data?.documents.find(d => d.documentCode === renewing);

  return (
    <Screen>
      <Title>Expiry calendar</Title>
      <Subtitle>
        Renew documents before they expire. An expired mandatory document blocks
        new trips.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data?.isDispatchLocked ? (
        <Notice tone="bad">
          {data.lockoutReason ?? 'Trips are locked until you renew documents.'}
        </Notice>
      ) : null}
      {chosen ? <RenewForm document={chosen} onDone={reload} /> : null}
      {data?.documents.map(document => (
        <Card key={document.documentCode}>
          <Row>
            <Strong>{document.documentName}</Strong>
            <Pill
              label={shortDate(document.expiryDate)}
              tone={statusTone(document.status)}
            />
          </Row>
          <Muted>
            {document.daysRemaining >= 0
              ? `${document.daysRemaining} days left`
              : 'Expired'}
            {document.certificateNumber
              ? ` · ${document.certificateNumber}`
              : ''}
          </Muted>
          {document.status !== 'VALID' ? (
            <Button
              label="Upload renewal"
              small
              variant="soft"
              onPress={() => setRenewing(document.documentCode)}
            />
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
