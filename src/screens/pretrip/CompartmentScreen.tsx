import React from 'react';
import {
  Button,
  Card,
  CheckField,
  FieldShell,
  FileField,
  Grid,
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
  field,
  goToStep,
  trips,
  useSubmit,
} from '../../api';
import {useField} from '../../state/formStore';

const bands = [
  {label: 'Deep frozen (−25 to −22°C)', value: 'DEEP_FROZEN'},
  {label: 'Frozen (−18 to −15°C)', value: 'FROZEN'},
  {label: 'Chilled (+2 to +8°C)', value: 'CHILLED'},
  {label: 'Controlled ambient (+15 to +25°C)', value: 'CONTROLLED_AMBIENT'},
];

function CompartmentFields({number}: {number: 1 | 2}) {
  return (
    <Card>
      <Strong>{`Compartment ${number} · door ${number}`}</Strong>
      <TextField
        name={`zoneName${number}`}
        label="Zone name"
        placeholder={number === 1 ? 'Main Chamber' : 'Chilled Zone'}
      />
      <SelectField
        name={`temperatureBand${number}`}
        label="Temperature band *"
        options={bands}
      />
      <Grid>
        <TextField
          name={`targetTemperatureCelsius${number}`}
          label="Setpoint °C *"
          signed
        />
        <TextField
          name={`volumeSharePercent${number}`}
          label="Volume share % *"
          initial={number === 1 ? '100' : ''}
          keyboardType="number-pad"
        />
      </Grid>
    </Card>
  );
}

function readCompartment(number: 1 | 2) {
  const band = field.text(`temperatureBand${number}`);
  const target = field.number(`targetTemperatureCelsius${number}`);
  const share = field.number(`volumeSharePercent${number}`);
  check(band, `Choose the temperature band for compartment ${number}`);
  check(target !== undefined, `Enter the setpoint for compartment ${number}`);
  check(
    share !== undefined,
    `Enter the volume share for compartment ${number}`,
  );
  return {
    compartmentNumber: number,
    doorNumber: number,
    zoneName:
      field.text(`zoneName${number}`) ||
      (number === 1 ? 'Main Chamber' : 'Compartment 2'),
    temperatureBand: band,
    targetTemperatureCelsius: target,
    volumeSharePercent: share,
  };
}

export function CompartmentScreen() {
  const {busy, run} = useSubmit();
  const [dual] = useField('isMultiCompartment', false);

  const submit = () =>
    run(async () => {
      const compartments = dual
        ? [readCompartment(1), readCompartment(2)]
        : [readCompartment(1)];
      const total = compartments.reduce(
        (sum, c) => sum + c.volumeSharePercent,
        0,
      );
      check(total === 100, 'Volume shares must add up to 100%');
      check(
        !dual || field.file('bulkheadPhoto'),
        'Add a photo of the fitted bulkhead wall',
      );
      check(
        field.bool('isAirflowClearanceVerified'),
        'Confirm the airflow clearance',
      );
      const {data} = await trips.compartmentLayout(activeTripId(), {
        isMultiCompartment: dual,
        compartments,
        bulkheadPhoto: dual ? field.file('bulkheadPhoto') : undefined,
        isAirflowClearanceVerified: true,
      });
      goToStep(data?.nextStep, 'pickup');
    });

  return (
    <Screen>
      <Title>Confirm compartment layout</Title>
      <Subtitle>
        Tell the loading team which door to use for each temperature zone.
      </Subtitle>
      <FieldShell label="Layout">
        <CheckField
          name="isMultiCompartment"
          label="Dual compartment (bulkhead wall fitted)"
        />
      </FieldShell>
      <CompartmentFields number={1} />
      {dual ? (
        <>
          <CompartmentFields number={2} />
          <FileField
            name="bulkheadPhoto"
            label="Bulkhead wall photo *"
            imagesOnly
          />
        </>
      ) : null}
      <FieldShell label="Airflow *">
        <CheckField
          name="isAirflowClearanceVerified"
          label="Airflow channels under the pallets are clear."
        />
      </FieldShell>
      <Button busy={busy} label="Confirm layout" next onPress={submit} />
    </Screen>
  );
}
