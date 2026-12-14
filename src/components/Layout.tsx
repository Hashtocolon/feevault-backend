import React from 'react';
import type {PropsWithChildren} from 'react';
import {StyleSheet, View} from 'react-native';

export function Row({children}: PropsWithChildren) {
  return <View style={styles.row}>{children}</View>;
}

/** Groups stacked content inside a Row or Grid. */
export function Column({children}: PropsWithChildren) {
  return <View style={styles.column}>{children}</View>;
}

/** Two equal columns that wrap onto more rows. */
export function Grid({children}: PropsWithChildren) {
  return (
    <View style={styles.grid}>
      {React.Children.map(children, child => (
        <View style={styles.cell}>{child}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginVertical: 2,
  },
  column: {flexShrink: 1},
  grid: {columnGap: 8, flexDirection: 'row', flexWrap: 'wrap'},
  cell: {flexBasis: '45%', flexGrow: 1},
});
