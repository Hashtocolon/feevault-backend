import React from 'react';
import {
  Button,
  FileField,
  Grid,
  Screen,
  SelectField,
  Subtitle,
  TextField,
  Title,
} from '../../components';
import {
  activeTripId,
  check,
  delivery,
  field,
  goToStep,
  useSubmit,
} from '../../api';
import {useField} from '../../state/formStore';

const sealOptions = [
  {label: 'Intact', value: 'INTACT'},
  {label: 'Damaged / mismatch', value: 'BROKEN'},
];

export function HandoverScreen() {
  const {busy, run} = useSubmit();
  const [seal] = useField('boltSealCondition', '');

  const submit = () =>
    run(async () => {
      const temperature = field.number('handoverTempCelsius');
      check(temperature !== undefined, 'Enter the handover temperature');
      check(seal, 'Choose the seal condition');
      check(field.file('boltSealCutPhoto'), 'Add a photo of the cut seal');
      check(
        field.files('cargoConditionPhotos').length,
        'Add at least one cargo photo',
      );
      check(
        field.text('receiverRepresentativeName'),
        'Enter the receiver representative name',
      );
      const {data} = await delivery.handoverEvidence(activeTripId(), {
        handoverTimestamp: new Date().toISOString(),
        compartmentHandoverTemps: [
          {
            compartmentNumber: field.number('deliveryCompartmentNumber') ?? 1,
            handoverTempCelsius: temperature,
          },
        ],
        boltSealIntact: seal === 'INTACT',
        boltSealCutPhoto: field.file('boltSealCutPhoto'),
        cargoConditionPhotos: field.files('cargoConditionPhotos'),
        receiverDockNumber: field.text('receiverDockNumber') || undefined,
        handoverNotes: field.text('handoverNotes') || undefined,
        receiverRepresentativeName: field.text('receiverRepresentativeName'),
      });
      goToStep(data?.nextStep, 'outcome');
    });

  return (
    <Screen>
      <Title>Capture delivery condition</Title>
      <Subtitle>
        Record the handover temperature and photos before the receiver decides.
      </Subtitle>
      <Grid>
        <TextField
          name="handoverTempCelsius"
          label="Handover temperature °C *"
          signed
        />
        <TextField
          name="receiverDockNumber"
          label="Dock"
          placeholder="Dock 3"
        />
      </Grid>
      <SelectField
        name="boltSealCondition"
        label="Seal condition *"
        options={sealOptions}
      />
      <FileField name="boltSealCutPhoto" label="Seal cut photo *" imagesOnly />
      <FileField
        name="cargoConditionPhotos"
        label="Cargo condition photos *"
        imagesOnly
        multiple
      />
      <TextField
        name="receiverRepresentativeName"
        label="Receiver representative *"
      />
      <TextField name="handoverNotes" label="Notes" multiline />
      <Button
        busy={busy}
        label="Continue to receiver outcome"
        next
        onPress={submit}
      />
    </Screen>
  );
}
