import React, {useEffect, useRef} from 'react';
import {StyleSheet, View} from 'react-native';
import {WebView} from 'react-native-webview';
import {
  Button,
  Card,
  Grid,
  Heading,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {getSession, home, trips, useApiData} from '../../api';
import {useDeviceLocation} from '../../hooks/useDeviceLocation';
import {go} from '../../navigation/navigation';
import {colors} from '../../theme';
import {SAMPLE_POSITION, mapHtml} from './mapHtml';

const source = {html: mapHtml, baseUrl: 'https://zoopp.invalid/'};

export function MapScreen() {
  const web = useRef<WebView>(null);
  const {active, position, start, stop} = useDeviceLocation();
  // Vehicle from the dashboard (API 9.1); place name from live status (API 20.1).
  const {data} = useApiData(async () => {
    const tripId = getSession().tripId;
    const [{data: dashboard}, live] = await Promise.all([
      home.dashboard(),
      tripId ? trips.liveStatus(tripId).catch(() => null) : null,
    ]);
    return {
      vehicleNumber: dashboard.assignedVehicle?.vehicleNumber,
      locationName: live?.data.currentLocationName,
    };
  });

  const showTruck = () => {
    if (position) {
      web.current?.injectJavaScript(
        `window.moveTruck && moveTruck(${position.lat}, ${position.lng}); true;`,
      );
    }
  };

  useEffect(showTruck, [position]);

  const center = () =>
    web.current?.injectJavaScript('window.centerTruck && centerTruck(); true;');

  const {lat, lng} = position ?? SAMPLE_POSITION;
  const coordinates = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return (
    <Screen>
      <Title>Live truck map</Title>
      <Subtitle>
        Start device GPS to place the truck marker at this phone's current
        location.
      </Subtitle>
      <Card>
        <Row>
          <Strong>{`Truck ${data?.vehicleNumber ?? '—'}`}</Strong>
          <Pill
            label={active ? 'GPS active' : 'GPS not active'}
            tone={active ? 'ok' : 'warn'}
          />
        </Row>
        {data?.locationName ? (
          <Muted>{`Trip location · ${data.locationName}`}</Muted>
        ) : null}
        <Muted>
          {position
            ? `Device GPS · ${coordinates} · ${position.at.toLocaleTimeString()}`
            : 'Start device GPS to place the truck on the map.'}
        </Muted>
      </Card>
      <View style={styles.map}>
        <WebView
          nestedScrollEnabled
          onLoadEnd={showTruck}
          originWhitelist={['*']}
          ref={web}
          source={source}
        />
      </View>
      <Grid>
        <Button
          icon="target"
          label={active ? 'Stop device GPS' : 'Start device GPS'}
          onPress={active ? stop : start}
        />
        <Button label="Center truck" onPress={center} variant="outline" />
      </Grid>
      <Muted>
        {position
          ? `Accuracy: ${Math.round(position.accuracy)} m`
          : 'Accuracy: not available'}
        {' · Map: OpenStreetMap'}
      </Muted>
      <Notice tone="warn">
        Device GPS updates this map only. Ops tracks the truck through its IoT
        tracker, so this phone does not upload positions from this screen.
      </Notice>
      <Card>
        <Heading>Tracking permissions</Heading>
        <Muted>
          Location is used only while this screen is open. Background tracking
          during a trip needs explicit consent and the approved tracking API.
        </Muted>
        <Button
          label="Review location consent"
          onPress={() => go('settings')}
          variant="soft"
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  map: {
    borderColor: colors.line,
    borderRadius: 14,
    borderWidth: 1,
    height: 380,
    marginVertical: 8,
    overflow: 'hidden',
  },
});
