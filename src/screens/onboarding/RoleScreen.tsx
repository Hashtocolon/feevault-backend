import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Icon} from '../../components';
import {
  getSession,
  goToStep,
  onboarding,
  updateSession,
  useSubmit,
} from '../../api';
import type {PartnerRole} from '../../api/session';
import {useField} from '../../state/formStore';
import {brand} from '../../theme';
import {AuthButton, AuthLayout} from './AuthLayout';

const roles = [
  {
    id: 'DRIVER',
    icon: 'truck',
    title: 'I drive for a fleet',
    text: 'A fleet owner gives you the truck and assigns your trips.',
  },
  {
    id: 'FLEET_OWNER',
    icon: 'building',
    title: 'I own a fleet',
    text: 'You manage trucks, invite drivers and assign trips.',
  },
  {
    id: 'OWNER_CUM_DRIVER',
    icon: 'steering',
    title: 'I own and drive my truck',
    text: 'You own the truck and drive it yourself.',
  },
] as const;

/** Where each role goes if the server sends no nextStep. */
const fallback = {
  DRIVER: 'fleetlink',
  FLEET_OWNER: 'profile',
  OWNER_CUM_DRIVER: 'profile',
} as const;

export function RoleScreen() {
  const [role, setRole] = useField<PartnerRole>('partnerRole', roles[0].id);
  const {busy, run} = useSubmit();

  const save = () =>
    run(async () => {
      const {data} = await onboarding.selectRole(role);
      const {user} = getSession();
      if (user) {
        updateSession({user: {...user, partnerRole: role}});
      }
      goToStep(data?.nextStep, fallback[role]);
    });
  return (
    <AuthLayout
      footer={
        <AuthButton
          busy={busy}
          disabled={false}
          label="Continue"
          onPress={save}
        />
      }
      subtitle="Choose the option that fits you best."
      title="How do you work?">
      <View accessibilityRole="radiogroup" style={styles.list}>
        {roles.map(({id, icon, title, text}) => {
          const selected = role === id;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{checked: selected}}
              key={id}
              onPress={() => setRole(id)}
              style={({pressed}) => [
                styles.card,
                selected && styles.cardSelected,
                pressed && styles.pressed,
              ]}>
              <View style={[styles.iconBox, selected && styles.iconSelected]}>
                <Icon
                  color={selected ? brand.ink : brand.accent}
                  name={icon}
                  size={28}
                />
              </View>
              <View style={styles.body}>
                <Text maxFontSizeMultiplier={1.3} style={styles.title}>
                  {title}
                </Text>
                <Text maxFontSizeMultiplier={1.3} style={styles.text}>
                  {text}
                </Text>
              </View>
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? (
                  <Icon color={brand.ink} name="check" size={16} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  list: {gap: 14},
  card: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 18,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 14,
    padding: 16,
  },
  cardSelected: {
    backgroundColor: 'rgba(201,232,107,0.12)',
    borderColor: brand.accent,
  },
  pressed: {opacity: 0.8},
  iconBox: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 14,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  iconSelected: {backgroundColor: brand.accent},
  body: {flex: 1, gap: 4},
  title: {color: '#fff', fontSize: 17, fontWeight: '800'},
  text: {color: brand.soft, fontSize: 13, lineHeight: 19},
  radio: {
    alignItems: 'center',
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: 12,
    borderWidth: 2,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  radioSelected: {backgroundColor: brand.accent, borderColor: brand.accent},
});
