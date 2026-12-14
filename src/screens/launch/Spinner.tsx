import React, {useEffect, useRef} from 'react';
import {Animated, Easing} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {brand} from '../../theme';

/** Rotating SVG arc. */
export function Spinner() {
  const turn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(turn, {
        duration: 900,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [turn]);

  const rotate = turn.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View accessibilityLabel="Loading" style={{transform: [{rotate}]}}>
      <Svg height={32} viewBox="0 0 32 32" width={32}>
        <Path
          d="M16 3A13 13 0 0 1 29 16"
          fill="none"
          stroke={brand.green}
          strokeLinecap="round"
          strokeWidth={3}
        />
      </Svg>
    </Animated.View>
  );
}
