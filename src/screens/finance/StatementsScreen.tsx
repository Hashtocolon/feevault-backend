import React from 'react';
import {Linking} from 'react-native';
import {
  Button,
  Card,
  Grid,
  Heading,
  ListItem,
  LoadState,
  Muted,
  Screen,
  SelectField,
  Subtitle,
  Title,
} from '../../components';
import {finance, useApiData, useSubmit} from '../../api';
import {useField} from '../../state/formStore';
import {inr, label, shortDate, statusTone} from '../../utils/format';
import {monthKey, monthName} from './month';

const months = [0, 1, 2, 3, 4, 5].map(back => {
  const key = monthKey(back);
  return {label: monthName(key), value: key};
});

export function StatementsScreen() {
  const [month] = useField('statementMonth', months[0].value);
  const {data, error, loading, reload} = useApiData(
    async () => (await finance.statements(month)).data,
  );
  const {busy, run} = useSubmit();

  // Reload when the driver picks another month.
  const shown = React.useRef(month);
  React.useEffect(() => {
    if (shown.current !== month) {
      shown.current = month;
      reload();
    }
  }, [month, reload]);

  const download = (format: 'PDF' | 'CSV') =>
    run(async () => {
      const {data: file} = await finance.exportStatement(month, format);
      await Linking.openURL(file.downloadUrl);
    });

  return (
    <Screen>
      <Title>Statements & deductions</Title>
      <Subtitle>Itemised payouts and downloadable monthly statements.</Subtitle>
      <SelectField name="statementMonth" label="Month" options={months} />
      <LoadState error={error} loading={loading} onRetry={reload} />
      {data && !loading ? (
        <>
          <Card>
            <Heading>{`${monthName(month)} · ${inr(
              data.summary.totalNetPayoutInr,
            )}`}</Heading>
            <Muted>
              {`${data.summary.completedTripsCount} trips · TDS ${inr(
                data.summary.totalTdsDeductedInr,
              )}`}
            </Muted>
            <Grid>
              <Button
                busy={busy}
                label="PDF"
                variant="soft"
                onPress={() => download('PDF')}
              />
              <Button
                busy={busy}
                label="CSV"
                variant="outline"
                onPress={() => download('CSV')}
              />
            </Grid>
          </Card>
          <Card>
            <Heading>Payouts</Heading>
            {data.settlements.length ? (
              data.settlements.map(item => (
                <ListItem
                  key={item.settlementId}
                  status={label(item.payoutStatus)}
                  subtitle={`${shortDate(item.completedDate)} · ${item.lane}`}
                  title={inr(item.netAmountInr)}
                  tone={statusTone(item.payoutStatus)}
                />
              ))
            ) : (
              <Muted>No payouts this month.</Muted>
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
