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
  field,
  goToStep,
  trips,
  useSubmit,
} from '../../api';

const packaging = [
  {label: 'Good and sealed', value: 'GOOD_SEALED'},
  {label: 'Damaged', value: 'DAMAGED'},
  {label: 'Wet / leaking', value: 'WET_LEAKING'},
  {label: 'Incorrect packaging', value: 'INCORRECT_PACKAGING'},
  {label: 'Labels missing', value: 'LABELS_MISSING'},
];

const labels = [
  {label: 'Compliant', value: 'COMPLIANT'},
  {label: 'Issue found', value: 'ISSUE_FOUND'},
];

export function CargoCheckScreen() {
  const {busy, run} = useSubmit();

  const submit = (cargoAccepted: boolean) =>
    run(async () => {
      const temperature = field.number('cargoIntakeTempCelsius');
      check(temperature !== undefined, 'Enter the core temperature');
      check(field.text('tempProbeId'), 'Enter the probe ID');
      check(
        field.file('cargoIntakeTempProbePhoto'),
        'Add a photo of the probe reading',
      );
      check(field.text('packagingCondition'), 'Choose the packaging condition');
      check(field.text('labelCompliance'), 'Choose the label check result');
      check(field.files('cargoPhotos').length, 'Add at least one cargo photo');
      const {data} = await trips.cargoCheck(activeTripId(), {
        cargoIntakeTempCelsius: temperature,
        tempProbeId: field.text('tempProbeId'),
        cargoIntakeTempProbePhoto: field.file('cargoIntakeTempProbePhoto'),
        packagingCondition: field.text('packagingCondition'),
        labelCompliance: field.text('labelCompliance'),
        cargoPhotos: field.files('cargoPhotos'),
        cargoAccepted,
      });
      goToStep(data?.nextStep, cargoAccepted ? 'loading' : 'refusal');
    });

  return (
    <Screen>
      <Title>Check the cargo</Title>
      <Subtitle>
        Probe the product core temperature and inspect the packaging before
        loading.
      </Subtitle>
      <Grid>
        <TextField
          name="cargoIntakeTempCelsius"
          label="Core temperature °C *"
          signed
        />
        <TextField name="tempProbeId" label="Probe ID *" />
      </Grid>
      <FileField
        name="cargoIntakeTempProbePhoto"
        label="Probe reading photo *"
        imagesOnly
      />
      <Grid>
        <SelectField
          name="packagingCondition"
          label="Packaging *"
          options={packaging}
        />
        <SelectField name="labelCompliance" label="Labels *" options={labels} />
      </Grid>
      <FileField
        name="cargoPhotos"
        label="Cargo batch photos *"
        imagesOnly
        multiple
      />
      <Grid>
        <Button
          busy={busy}
          label="Refuse cargo"
          variant="danger"
          onPress={() => submit(false)}
        />
        <Button busy={busy} label="Accept cargo" onPress={() => submit(true)} />
      </Grid>
    </Screen>
  );
}
