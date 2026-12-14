import React from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import {colors} from '../theme';
import {Button} from './Button';
import {Notice} from './Notice';

type LoadStateProps = {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Spinner while loading, or the error with a retry button. */
export function LoadState({loading, error, onRetry}: LoadStateProps) {
  if (loading) {
    return (
      <View style={styles.spinner}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!error) {
    return null;
  }
  return (
    <>
      <Notice tone="bad">{error}</Notice>
      <Button label="Try again" variant="soft" onPress={onRetry} />
    </>
  );
}

const styles = StyleSheet.create({spinner: {paddingVertical: 16}});
