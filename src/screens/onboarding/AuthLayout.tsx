import React from 'react';
import type {PropsWithChildren, ReactNode} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import {brand} from '../../theme';

type AuthLayoutProps = PropsWithChildren<{
  title: string;
  subtitle: ReactNode;
  footer?: ReactNode;
  onBack?: () => void;
}>;

/** Brand-colored page shared by the login and OTP screens. */
export function AuthLayout({
  title,
  subtitle,
  footer,
  onBack,
  children,
}: AuthLayoutProps) {
  const {top, bottom} = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {paddingBottom: bottom + 24, paddingTop: top + 8},
        ]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          {onBack ? (
            <Pressable
              accessibilityLabel="Back"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onBack}
              style={styles.back}>
              <Svg height={24} viewBox="0 0 24 24" width={24}>
                <Path
                  d="M19 12H5M11 6L5 12L11 18"
                  fill="none"
                  stroke="#fff"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                />
              </Svg>
            </Pressable>
          ) : null}
        </View>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.2}
          style={styles.title}>
          {title}
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.subtitle}>
          {subtitle}
        </Text>
        {children}
        <View style={styles.footer}>{footer}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type AuthButtonProps = {
  label: string;
  disabled: boolean;
  onPress: () => void;
  /** Shows a spinner while a request runs. */
  busy?: boolean;
};

export function AuthButton({label, disabled, onPress, busy}: AuthButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{disabled: disabled || busy, busy}}
      disabled={disabled || busy}
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        disabled && styles.buttonDisabled,
        pressed && styles.pressed,
      ]}>
      {busy ? (
        <ActivityIndicator color={brand.ink} />
      ) : (
        <Text
          maxFontSizeMultiplier={1.2}
          style={[styles.buttonText, disabled && styles.buttonTextDisabled]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {backgroundColor: brand.background, flex: 1},
  content: {flexGrow: 1, paddingHorizontal: 20},
  top: {height: 56, justifyContent: 'center'},
  back: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  title: {
    color: '#fff',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: brand.soft,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 28,
    marginTop: 6,
  },
  footer: {flexGrow: 1, justifyContent: 'flex-end', paddingTop: 32},
  button: {
    alignItems: 'center',
    backgroundColor: brand.accent,
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 24,
    minHeight: 56,
  },
  buttonDisabled: {backgroundColor: 'rgba(255,255,255,0.14)'},
  buttonText: {color: brand.ink, fontSize: 16, fontWeight: '800'},
  buttonTextDisabled: {color: brand.soft, opacity: 0.8},
  pressed: {opacity: 0.75},
});
