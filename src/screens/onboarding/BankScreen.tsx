import React from 'react';
import {
  Button,
  Muted,
  Screen,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {check, field, goToStep, onboarding, useSubmit} from '../../api';
import {toast} from '../../state/toastStore';

export function BankScreen() {
  const {busy, run} = useSubmit();

  const submit = () =>
    run(async () => {
      const accountNumber = field.text('accountNumber');
      const ifscCode = field.text('ifscCode').toUpperCase();
      const upiId = field.text('upiId');
      check(field.text('accountHolderName'), 'Enter the account holder name');
      check(
        /^\d{8,18}$/.test(accountNumber),
        'Enter a bank account number of 8 to 18 digits',
      );
      check(
        accountNumber === field.text('confirmAccountNumber'),
        'The account numbers do not match',
      );
      check(
        /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode),
        'Enter a valid 11-character IFSC, for example HDFC0001234',
      );
      check(
        !upiId || upiId.includes('@'),
        'Enter a valid UPI ID, like name@bank',
      );
      const {data, message} = await onboarding.bank({
        accountHolderName: field.text('accountHolderName'),
        accountNumber,
        confirmAccountNumber: accountNumber,
        ifscCode,
        upiId: upiId || undefined,
      });
      toast(message || 'Bank details saved. Verification started.');
      goToStep(data?.nextStep, 'background');
    });

  return (
    <Screen>
      <Title>Where should payouts go?</Title>
      <Subtitle>
        Add the bank account for trip payments and reimbursements.
      </Subtitle>
      <TextField name="accountHolderName" label="Account holder name *" />
      <TextField
        name="accountNumber"
        label="Bank account number *"
        keyboardType="number-pad"
        secure
      />
      <TextField
        name="confirmAccountNumber"
        label="Confirm account number *"
        keyboardType="number-pad"
        secure
      />
      <TextField
        name="ifscCode"
        label="IFSC *"
        placeholder="HDFC0001234"
        maxLength={11}
      />
      <TextField
        name="upiId"
        label="UPI ID (optional)"
        placeholder="name@bank"
      />
      <Muted>
        We send ₹1 to this account to check that the name matches yours.
      </Muted>
      <Button busy={busy} label="Save bank details" next onPress={submit} />
    </Screen>
  );
}
