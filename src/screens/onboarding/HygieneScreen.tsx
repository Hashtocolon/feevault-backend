import React from 'react';
import {Button, FileField, Screen, Subtitle, Title} from '../../components';
import {check, field, useSubmit} from '../../api';
import {go} from '../../navigation/navigation';

/** First half of the reefer & hygiene KYC; the reefer screen sends both. */
export function HygieneScreen() {
  const {run} = useSubmit();

  const next = () =>
    run(async () => {
      check(field.file('pestControlCert'), 'Add the pest control certificate');
      check(
        field.file('containerInteriorPhoto'),
        'Add a photo of the clean container interior',
      );
      go('reefer');
    });

  return (
    <Screen>
      <Title>Hygiene certification</Title>
      <Subtitle>
        Show that the refrigerated cargo area is clean, washed and pest-free.
      </Subtitle>
      <FileField
        name="pestControlCert"
        label="Pest control & fumigation certificate *"
      />
      <FileField
        name="containerInteriorPhoto"
        label="Clean container interior photo *"
        imagesOnly
      />
      <Button label="Continue" next onPress={next} />
    </Screen>
  );
}
