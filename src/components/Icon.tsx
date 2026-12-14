import React from 'react';
import type {ColorValue} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {colors} from '../theme';

/** Line icons drawn on a 24 x 24 grid. */
export const iconPaths = {
  arrowDown: 'M12 5V19M6 13L12 19L18 13',
  arrowLeft: 'M19 12H5M11 6L5 12L11 18',
  arrowRight: 'M5 12H19M13 6L19 12L13 18',
  bank: 'M3 9L12 4L21 9ZM5 12V17M10 12V17M14 12V17M19 12V17M3 20H21',
  bell: 'M6 16V11A6 6 0 0 1 18 11V16L20 18H4ZM10 21H14',
  box: 'M12 3L20 7.5V16.5L12 21L4 16.5V7.5ZM4 7.5L12 12L20 7.5M12 12V21',
  building:
    'M5 21V4H15V21M15 9H20V21M3 21H21M8.5 8H11.5M8.5 12H11.5M8.5 16H11.5',
  check: 'M5 12.5L10 17.5L19 7',
  chevronDown: 'M6 9L12 15L18 9',
  close: 'M6 6L18 18M18 6L6 18',
  door: 'M6 21V3H17V21M3.5 21H20.5M13.5 12V12.1',
  file: 'M6 3H14L18 7V21H6ZM14 3V7H18M9 12H15M9 16H15',
  half: 'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM12 3V21',
  home: 'M4 11L12 4L20 11V20H14V14H10V20H4Z',
  idCard:
    'M3 5H21V19H3ZM8 11.6A1.8 1.8 0 1 0 8 8A1.8 1.8 0 1 0 8 11.6ZM5.5 16A2.5 2.2 0 0 1 10.5 16M14 10H18M14 14H18',
  lock: 'M5 11H19V21H5ZM8 11V8A4 4 0 0 1 16 8V11',
  medical: 'M9 4H15V9H20V15H15V20H9V15H4V9H9Z',
  pin: 'M12 21C8 16.5 5.5 13.3 5.5 10A6.5 6.5 0 0 1 18.5 10C18.5 13.3 16 16.5 12 21ZM12 12.5A2.5 2.5 0 1 0 12 7.5A2.5 2.5 0 1 0 12 12.5Z',
  plus: 'M12 5V19M5 12H19',
  receipt:
    'M5 3L7.5 4.5L10 3L12 4.5L14 3L16.5 4.5L19 3V21L16.5 19.5L14 21L12 19.5L10 21L7.5 19.5L5 21ZM9 9H15M9 13H15',
  route:
    'M6 20A2 2 0 1 0 6 16A2 2 0 1 0 6 20ZM18 8A2 2 0 1 0 18 4A2 2 0 1 0 18 8ZM8 18H15A3 3 0 0 0 15 12H9A3 3 0 0 1 9 6H16',
  rupee: 'M7 5H17M7 9.5H17M7 5H9.5A4.5 4.5 0 0 1 9.5 14H7L14 20',
  shield:
    'M12 3L19 6V11C19 16 16 19.5 12 21C8 19.5 5 16 5 11V6ZM9 12L11.2 14.2L15 10',
  snowflake:
    'M12 3V21M4.2 7.5L19.8 16.5M19.8 7.5L4.2 16.5M9.5 4.5L12 7L14.5 4.5M9.5 19.5L12 17L14.5 19.5',
  sos: 'M7 9C6.2 7.8 2.8 7.9 2.8 10C2.8 12.3 7.2 11.7 7.2 14C7.2 16.2 3.5 16.2 2.6 14.8M12 8.2A2.3 3.8 0 1 1 12 15.8A2.3 3.8 0 1 1 12 8.2ZM21.2 9C20.4 7.8 17 7.9 17 10C17 12.3 21.4 11.7 21.4 14C21.4 16.2 17.7 16.2 16.8 14.8',
  star: 'M12 3.5L14.6 8.9L20.5 9.7L16.2 13.8L17.3 19.7L12 16.9L6.7 19.7L7.8 13.8L3.5 9.7L9.4 8.9Z',
  steering:
    'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM12 9.5A2.5 2.5 0 1 0 12 14.5A2.5 2.5 0 1 0 12 9.5ZM3.2 11L9.5 11.5M20.8 11L14.5 11.5M12 14.5V21',
  target:
    'M12 5A7 7 0 1 0 12 19A7 7 0 1 0 12 5ZM12 2V5M12 19V22M2 12H5M19 12H22M12 12V12.1',
  thermometer: 'M10 14V5A2 2 0 0 1 14 5V14A4 4 0 1 1 10 14ZM12 9V17',
  truck:
    'M5 17H2.5V6H14.5V17H9.5M14.5 10H18.5L21.5 13.5V17H19.5M7.25 19.2A2.2 2.2 0 1 0 7.25 14.8A2.2 2.2 0 1 0 7.25 19.2ZM17.25 19.2A2.2 2.2 0 1 0 17.25 14.8A2.2 2.2 0 1 0 17.25 19.2Z',
  user: 'M12 12A4 4 0 1 0 12 4A4 4 0 1 0 12 12ZM4.5 20.5A7.5 6 0 0 1 19.5 20.5',
  warning: 'M12 4L21 20H3ZM12 10V14M12 17V17.1',
} as const;

export type IconName = keyof typeof iconPaths;

type IconProps = {name: IconName; size?: number; color?: ColorValue};

/** Decorative SVG icon. Put the accessible label on the parent. */
export function Icon({name, size = 20, color = colors.text}: IconProps) {
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={iconPaths[name]}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </Svg>
  );
}
