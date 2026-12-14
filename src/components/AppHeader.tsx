import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {go} from '../navigation/navigation';
import {colors} from '../theme';
import {Icon} from './Icon';
import type {IconName} from './Icon';
import {Pill} from './Pill';
import {ZooppLogo} from './ZooppLogo';

type AppHeaderProps = {
  /** Screen title. Without it, the Zoopp logo is shown. */
  title?: string;
  onBack?: () => void;
  showActions?: boolean;
};

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
};

function IconButton({icon, label, onPress, danger}: IconButtonProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={[styles.iconButton, danger && styles.danger]}>
      <Icon name={icon} size={22} />
    </Pressable>
  );
}

export function AppHeader({title, onBack, showActions}: AppHeaderProps) {
  const {top} = useSafeAreaInsets();
  return (
    <View style={[styles.header, {paddingTop: top + 8}]}>
      {onBack ? (
        <IconButton icon="arrowLeft" label="Back" onPress={onBack} />
      ) : null}
      {title ? (
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
      ) : (
        <View style={styles.brand}>
          <ZooppLogo width={76} />
          <View>
            <Pill label="FTL" tone="lime" />
          </View>
        </View>
      )}
      {showActions ? (
        <>
          <IconButton
            danger
            icon="sos"
            label="Emergency"
            onPress={() => go('emergency')}
          />
          <IconButton
            icon="bell"
            label="Notifications"
            onPress={() => go('notifications')}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 8,
    paddingHorizontal: 14,
  },
  title: {color: colors.text, flex: 1, fontSize: 16, fontWeight: '800'},
  brand: {alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10},
  iconButton: {
    alignItems: 'center',
    backgroundColor: colors.surfaceRaised,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  danger: {backgroundColor: colors.red},
});
