import {Platform} from 'react-native';

/** Zoopp driver brand colors. */
export const brand = {
  background: '#0e1116',
  soft: '#a3acb9',
  green: '#00ff8c',
  accent: '#c9e86b',
  ink: '#102b36',
} as const;

/** Colors by role. Every screen uses the brand background. */
export const colors = {
  background: brand.background,
  surface: '#171b22',
  surfaceRaised: '#232933',
  line: '#2d3440',
  text: '#fff',
  muted: brand.soft,
  accent: brand.accent,
  onAccent: brand.ink,
  input: '#1b2029',
  inputText: '#fff',
  inputMuted: '#7d8794',
  red: '#d94343',
  redSoft: '#ffc9c9',
  white: '#fff',
} as const;

/** Pale pills that stand out on the dark background. */
export const tones = {
  neutral: {bg: '#edf2f3', text: '#526a72'},
  ok: {bg: '#e6f6ef', text: '#08764f'},
  warn: {bg: '#fff5dc', text: '#825b17'},
  bad: {bg: '#fff0f0', text: '#9d3535'},
  info: {bg: '#eaf4fc', text: '#1b659e'},
  lime: {bg: '#f0f8d9', text: '#577718'},
} as const;

export type Tone = keyof typeof tones;

export const monoFont = Platform.select({
  ios: 'Menlo',
  default: 'monospace',
});
