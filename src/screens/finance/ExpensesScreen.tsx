import React from 'react';
import {
  Button,
  Card,
  DateField,
  FileField,
  Grid,
  Heading,
  ListItem,
  Muted,
  Row,
  Screen,
  SelectField,
  Strong,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  clockTime,
  currentPosition,
  field,
  finance,
  getSession,
  useApiData,
  useSubmit,
} from '../../api';
import {getField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {inr, label, shortDate, statusTone} from '../../utils/format';

const types = [
  {label: 'Fuel', value: 'FUEL'},
  {label: 'Toll', value: 'TOLL'},
  {label: 'Loading labour', value: 'LOADING_LABOUR'},
  {label: 'Cold store entry', value: 'COLD_STORE_ENTRY'},
  {label: 'Vehicle repair', value: 'VEHICLE_REPAIR'},
  {label: 'Reefer repair', value: 'REEFER_REPAIR'},
  {label: 'Weigh bridge', value: 'WEIGH_BRIDGE'},
  {label: 'Other', value: 'OTHER'},
];

export function ExpensesScreen() {
  const {busy, run} = useSubmit();
  const tripId = getSession().tripId;
  const list = useApiData(
    tripId ? async () => (await finance.expenses(tripId)).data : null,
  );

  const submit = () =>
    run(async () => {
      const type = field.text('expenseType');
      const amount = field.number('amountInr');
      const date = getField<Date | null>('expenseDate');
      check(type, 'Choose the expense type');
      check(amount !== undefined && amount > 0, 'Enter the amount');
      check(date, 'Choose the expense date');
      check(
        type !== 'FUEL' || field.text('vendorName'),
        'Enter the fuel station name',
      );
      check(field.file('receiptPhoto'), 'Add the receipt photo');
      const position = await currentPosition();
      const {message} = await finance.addExpense(activeTripId(), {
        expenseType: type,
        amountInr: amount,
        expenseDate: field.date('expenseDate'),
        expenseTime: clockTime(date),
        vendorName: field.text('vendorName') || undefined,
        gstInvoiceNumber: field.text('gstInvoiceNumber') || undefined,
        gstAmountInr: field.number('gstAmountInr'),
        receiptPhoto: field.file('receiptPhoto'),
        locationLatitude: position?.latitude,
        locationLongitude: position?.longitude,
        isPreFilled: false,
        notes: field.text('expenseNotes') || undefined,
      });
      toast(message || 'Expense submitted for approval');
      list.reload();
    });

  return (
    <Screen>
      <Title>Trip expenses</Title>
      <Subtitle>
        Add each expense with its receipt. No receipt, no claim.
      </Subtitle>
      <SelectField name="expenseType" label="Expense type *" options={types} />
      <Grid>
        <TextField
          name="amountInr"
          label="Amount ₹ *"
          keyboardType="decimal-pad"
        />
        <DateField name="expenseDate" label="Date & time *" withTime />
      </Grid>
      <TextField
        name="vendorName"
        label="Vendor / place"
        placeholder="Indian Oil, NH-44 Krishnagiri"
      />
      <Grid>
        <TextField name="gstInvoiceNumber" label="GST invoice no." />
        <TextField
          name="gstAmountInr"
          label="GST amount ₹"
          keyboardType="decimal-pad"
        />
      </Grid>
      <FileField name="receiptPhoto" label="Receipt photo *" />
      <TextField name="expenseNotes" label="Notes" multiline />
      <Button busy={busy} label="Submit expense" onPress={submit} />
      {list.data ? (
        <Card>
          <Heading>Submitted for this trip</Heading>
          {list.data.expenses.map(expense => (
            <ListItem
              key={expense.expenseId}
              status={label(expense.status)}
              subtitle={`${inr(expense.amountInr)} · ${shortDate(
                expense.expenseDate,
              )}`}
              title={expense.vendorName ?? label(expense.expenseType)}
              tone={statusTone(expense.status)}
            />
          ))}
          <Row>
            <Muted>Total claimed</Muted>
            <Strong>{inr(list.data.totalExpenseClaimInr)}</Strong>
          </Row>
          <Row>
            <Muted>Approved</Muted>
            <Strong>{inr(list.data.approvedReimbursementsInr)}</Strong>
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
