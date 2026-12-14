import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {formatSeconds, useCountdown} from '../../hooks/useCountdown';
import {
  auth,
  routeAfterLogin,
  updateSession,
  useSubmit,
  withCountryCode,
} from '../../api';
import {backToLogin} from '../../navigation/navigation';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {brand} from '../../theme';
import {AuthButton, AuthLayout} from './AuthLayout';

const OTP_LENGTH = 6;
const boxes = Array.from({length: OTP_LENGTH}, (_, index) => index);

export function OtpScreen() {
  const [mobile] = useField('mobile_number', '');
  const [otp, setOtp] = useState('');
  const [focused, setFocused] = useState(false);
  const {left, restart} = useCountdown(120);

  const {busy, run} = useSubmit();
  const mobileNumber = withCountryCode(mobile);

  const verify = () =>
    run(async () => {
      const {data} = await auth.verifyOtp(mobileNumber, otp);
      updateSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
      routeAfterLogin(data.user);
    });

  const resend = () =>
    run(async () => {
      const {message} = await auth.resendOtp(mobileNumber);
      setOtp('');
      restart();
      toast(message || 'A new OTP has been sent');
    });

  return (
    <AuthLayout
      onBack={backToLogin}
      subtitle={
        <>
          Enter the 6-digit code sent to{' '}
          <Text style={styles.mobile}>{`+91\u00a0${mobile}`}</Text>
        </>
      }
      title="Verify your number">
      <View style={styles.boxes}>
        {boxes.map(index => {
          const digit = otp[index];
          const isActive = focused && index === otp.length;
          return (
            <View
              key={index}
              style={[
                styles.box,
                digit !== undefined && styles.boxFilled,
                isActive && styles.boxActive,
              ]}>
              <Text maxFontSizeMultiplier={1.2} style={styles.digit}>
                {digit}
              </Text>
            </View>
          );
        })}
        {/* One invisible input over the boxes, so paste and SMS autofill work. */}
        <TextInput
          accessibilityLabel="6-digit OTP"
          autoComplete="sms-otp"
          autoFocus
          caretHidden
          keyboardType="number-pad"
          onBlur={() => setFocused(false)}
          onChangeText={text =>
            setOtp(text.replace(/\D/g, '').slice(0, OTP_LENGTH))
          }
          onFocus={() => setFocused(true)}
          selectionColor="transparent"
          style={styles.input}
          textContentType="oneTimeCode"
          underlineColorAndroid="transparent"
          value={otp}
        />
      </View>
      <View style={styles.row}>
        <Text maxFontSizeMultiplier={1.3} style={styles.timer}>
          {left ? `OTP expires in ${formatSeconds(left)}` : 'OTP expired'}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          hitSlop={12}
          onPress={resend}>
          <Text maxFontSizeMultiplier={1.3} style={styles.link}>
            Resend OTP
          </Text>
        </Pressable>
      </View>
      <AuthButton
        busy={busy}
        disabled={otp.length !== OTP_LENGTH || left === 0}
        label="Verify & continue"
        onPress={verify}
      />
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={backToLogin}
        style={styles.change}>
        <Text maxFontSizeMultiplier={1.3} style={styles.link}>
          Change mobile number
        </Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  mobile: {color: '#fff', fontWeight: '800'},
  boxes: {flexDirection: 'row', gap: 8},
  box: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'transparent',
    borderRadius: 14,
    borderWidth: 2,
    flex: 1,
    height: 60,
    justifyContent: 'center',
  },
  boxFilled: {backgroundColor: 'rgba(255,255,255,0.22)'},
  boxActive: {borderColor: brand.accent},
  digit: {color: '#fff', fontSize: 24, fontWeight: '800'},
  input: {
    ...StyleSheet.absoluteFillObject,
    color: 'transparent',
    padding: 0,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  timer: {color: brand.soft, fontSize: 14},
  link: {color: brand.accent, fontSize: 14, fontWeight: '800'},
  change: {alignSelf: 'center', marginTop: 22},
});
