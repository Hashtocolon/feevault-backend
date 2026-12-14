import {StackActions, useNavigation} from '@react-navigation/native';
import React, {useEffect} from 'react';
import {StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ZooppLogo} from '../../components/ZooppLogo';
import {brand} from '../../theme';
import {Spinner} from './Spinner';

const DURATION_MS = 2500;

/** First screen of the app. Moves on to the intro by itself. */
export function LaunchScreen() {
  const navigation = useNavigation();
  const {width} = useWindowDimensions();
  const {bottom} = useSafeAreaInsets();

  useEffect(() => {
    const timer = setTimeout(
      () => navigation.dispatch(StackActions.replace('splash')),
      DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <View style={styles.root}>
      <ZooppLogo width={Math.min(width * 0.76, 360)} />
      <Text
        adjustsFontSizeToFit
        accessibilityRole="header"
        numberOfLines={1}
        style={styles.title}>
        Drive Cold. Deliver Fresh.
      </Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.subtitle}>
        For Reefer Truck Drivers Across India
      </Text>
      <View style={[styles.spinner, {bottom: bottom + 56}]}>
        <Spinner />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    backgroundColor: brand.background,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
    marginTop: 44,
    textAlign: 'center',
  },
  subtitle: {
    color: brand.soft,
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8,
    textAlign: 'center',
  },
  spinner: {position: 'absolute'},
});
