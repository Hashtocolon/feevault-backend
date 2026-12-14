import React, {useRef, useState} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import {openLogin} from '../../navigation/navigation';
import {brand} from '../../theme';
import {
  DeliveryIllustration,
  TemperatureIllustration,
  TruckIllustration,
} from './illustrations';

const pages = [
  {
    Illustration: TruckIllustration,
    title: 'Get Reefer Loads\nOn Your Route.',
    text: 'Go online and receive dedicated full-truck trips, with route, cargo and earnings shown upfront.',
  },
  {
    Illustration: TemperatureIllustration,
    title: 'Live Temperature\n& GPS Tracking.',
    text: 'Log compartment temperature and see your truck on the map to keep every load in range.',
  },
  {
    Illustration: DeliveryIllustration,
    title: 'Verified Delivery\n& Clear Payouts.',
    text: 'Confirm delivery with OTP and handover temperature, then track your earnings trip by trip.',
  },
];

const twoDigits = (n: number) => String(n).padStart(2, '0');

/** Three swipeable pages shown before login. */
export function IntroScreen() {
  const {width} = useWindowDimensions();
  const {top, bottom} = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);
  const isLast = page === pages.length - 1;

  const next = () =>
    isLast
      ? openLogin()
      : scroll.current?.scrollTo({animated: true, x: (page + 1) * width});

  return (
    <View
      style={[styles.root, {paddingBottom: bottom + 24, paddingTop: top + 8}]}>
      <View style={styles.header}>
        <Text maxFontSizeMultiplier={1.2} style={styles.wordmark}>
          zoopp
        </Text>
        {isLast ? null : (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={openLogin}
            style={styles.skip}>
            <Text maxFontSizeMultiplier={1.2} style={styles.skipText}>
              Skip
            </Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        horizontal
        onScroll={({nativeEvent}) =>
          setPage(Math.round(nativeEvent.contentOffset.x / width))
        }
        pagingEnabled
        ref={scroll}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}>
        {pages.map(({Illustration, title, text}) => (
          <View key={title} style={[styles.page, {width}]}>
            <View style={styles.illustration}>
              <Illustration width={Math.min(width * 0.8, 400)} />
            </View>
            <Text
              accessibilityRole="header"
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              numberOfLines={2}
              style={styles.title}>
              {title}
            </Text>
            <Text maxFontSizeMultiplier={1.3} style={styles.text}>
              {text}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <Text
          accessibilityLabel={`Page ${page + 1} of ${pages.length}`}
          maxFontSizeMultiplier={1.2}
          style={styles.count}>
          {twoDigits(page + 1)}
          <Text style={styles.total}>/{twoDigits(pages.length)}</Text>
        </Text>
        <Pressable
          accessibilityLabel={isLast ? 'Get started' : 'Next'}
          accessibilityRole="button"
          onPress={next}
          style={({pressed}) => [
            styles.next,
            isLast && styles.start,
            pressed && styles.pressed,
          ]}>
          {isLast ? (
            <Text maxFontSizeMultiplier={1.2} style={styles.startText}>
              Get started
            </Text>
          ) : null}
          <Svg height={24} viewBox="0 0 24 24" width={24}>
            <Path
              d="M5 12H19M13 6L19 12L13 18"
              fill="none"
              stroke={brand.ink}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
            />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {backgroundColor: brand.background, flex: 1},
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 20,
  },
  wordmark: {color: '#fff', fontSize: 23, fontWeight: '800'},
  skip: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  skipText: {color: '#fff', fontSize: 14, fontWeight: '700'},
  page: {paddingHorizontal: 20},
  illustration: {alignItems: 'center', flex: 1, justifyContent: 'center'},
  title: {
    color: '#fff',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    lineHeight: 37,
  },
  text: {
    color: brand.soft,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 12,
    minHeight: 88,
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 20,
  },
  count: {color: '#fff', fontSize: 25, fontWeight: '800'},
  total: {fontSize: 14},
  next: {
    alignItems: 'center',
    backgroundColor: brand.accent,
    borderRadius: 29,
    flexDirection: 'row',
    gap: 10,
    height: 58,
    justifyContent: 'center',
    minWidth: 58,
  },
  start: {paddingHorizontal: 24},
  startText: {color: brand.ink, fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.75},
});
