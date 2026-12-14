import React from 'react';
import {Screen, Subtitle, Title} from '../../components';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';
import {VehicleForm} from '../onboarding/VehicleScreen';

export function AddVehicleScreen() {
  return (
    <Screen>
      <Title>Add a fleet vehicle</Title>
      <Subtitle>
        Ops checks the documents before the vehicle can take trips.
      </Subtitle>
      <VehicleForm
        saveLabel="Submit vehicle"
        onSaved={() => {
          toast('Vehicle submitted for verification');
          go('fleet');
        }}
      />
    </Screen>
  );
}
