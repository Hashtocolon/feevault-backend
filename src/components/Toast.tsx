import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useToastMessage} from '../state/toastStore';
import {brand, colors} from '../theme';

export function Toast() {
  const message = useToastMessage();
  if (!message) {
    return null;
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={styles.toast}>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    alignSelf: 'center',
    backgroundColor: brand.ink,
    borderRadius: 10,
    bottom: 90,
    maxWidth: '90%',
    paddingHorizontal: 16,
    paddingVertical: 11,
    position: 'absolute',
  },
  text: {color: colors.white, fontSize: 13},
});
