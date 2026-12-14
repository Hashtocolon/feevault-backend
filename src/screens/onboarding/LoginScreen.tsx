import React from 'react';
import {Keyboard, StyleSheet, Text, TextInput, View} from 'react-native';
import {auth, useSubmit, withCountryCode} from '../../api';
import {go} from '../../navigation/navigation';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {brand, colors} from '../../theme';
import {AuthButton, AuthLayout} from './AuthLayout';

/** Keeps 10 digits, dropping a pasted or autofilled +91 or 0 prefix. */
const cleanMobile = (text: string) =>
  text
    .replace(/\D/g, '')
    .replace(/^(91|0)(?=\d{10}$)/, '')
    .slice(0, 10);

export function LoginScreen() {
  const [mobile, setMobile] = useField('mobile_number', '');

  const {busy, run} = useSubmit();

  const sendOtp = () =>
    run(async () => {
      Keyboard.dismiss();
      const {message} = await auth.sendOtp(withCountryCode(mobile));
      toast(message || 'OTP sent');
      go('otp');
    });

  return (
    <AuthLayout
      footer={
        // TODO: open the real pages once their URLs are available.
        <Text maxFontSizeMultiplier={1.3} style={styles.terms}>
          By continuing, you agree to our{' '}
          <Text
            accessibilityRole="link"
            onPress={() => toast('Terms of Service will be added soon')}
            style={styles.link}>
            Terms of Service
          </Text>{' '}
          and{' '}
          <Text
            accessibilityRole="link"
            onPress={() => toast('Privacy Policy will be added soon')}
            style={styles.link}>
            Privacy Policy
          </Text>
          .
        </Text>
      }
      subtitle="Enter your mobile number to get an OTP."
      title="Log in or sign up">
      <Text maxFontSizeMultiplier={1.3} style={styles.label}>
        Mobile number
      </Text>
      <View style={styles.field}>
        <Text maxFontSizeMultiplier={1.2} style={styles.code}>
          +91
        </Text>
        <View style={styles.divider} />
        <TextInput
          accessibilityLabel="Mobile number"
          autoComplete="tel"
          keyboardType="number-pad"
          maxFontSizeMultiplier={1.2}
          onChangeText={text => setMobile(cleanMobile(text))}
          placeholder="Mobile number"
          placeholderTextColor={colors.inputMuted}
          selectionColor={colors.accent}
          style={styles.input}
          textContentType="telephoneNumber"
          value={mobile}
        />
      </View>
      <AuthButton
        busy={busy}
        disabled={mobile.length !== 10}
        label="Send OTP"
        onPress={sendOtp}
      />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  label: {color: '#fff', fontSize: 13, fontWeight: '700', marginBottom: 8},
  field: {
    alignItems: 'center',
    backgroundColor: colors.input,
    borderColor: colors.line,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 58,
    paddingLeft: 18,
  },
  code: {color: colors.text, fontSize: 17, fontWeight: '800'},
  divider: {
    backgroundColor: colors.line,
    height: 24,
    marginLeft: 12,
    width: 1.5,
  },
  input: {
    alignSelf: 'stretch',
    color: colors.text,
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingVertical: 0,
  },
  terms: {
    color: brand.soft,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  link: {color: brand.accent, fontWeight: '800'},
});
