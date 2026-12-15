/**
 * One palette for every sprite and tile. Sprite rows in sprites.ts use these
 * single-character keys; '.' is transparent.
 */
export const PALETTE: Record<string, string> = {
  k: '#0d0b14', // void / outline
  d: '#1d1926', // stone-900
  s: '#2e2839', // stone-700
  f: '#463d55', // stone-500
  l: '#685c79', // stone-300
  b: '#e8dcc0', // bone
  B: '#b3a68a', // bone shade
  t: '#f2a541', // torch
  r: '#e8642c', // flame
  y: '#fff3b0', // flame core
  R: '#c8324a', // blood
  g: '#f7d154', // gold
  G: '#b8862b', // gold shade
  m: '#5f8f3e', // moss
  M: '#8cc152', // moss light
  n: '#3c5e2a', // moss dark
  p: '#7a4b8c', // dusk (bat)
  P: '#a974b8', // dusk light
  q: '#4a2d5a', // dusk dark
  c: '#5fd3c9', // portal
  C: '#d8fff8', // portal pale
  w: '#ffffff',
  h: '#e0a378', // skin
  H: '#b5764d', // skin shade
  i: '#8a93a6', // iron
  I: '#c9d1dd', // iron light
  e: '#7a4a2a', // leather
  E: '#4e2e1c', // leather dark
  o: '#9c3d2e', // cloak
  O: '#c45a3c', // cloak light
};

/** Same palette as numbers, for Phaser tints and graphics fills. */
export const COLOR = {
  void: 0x0d0b14,
  stone900: 0x1d1926,
  stone700: 0x2e2839,
  stone500: 0x463d55,
  stone300: 0x685c79,
  bone: 0xe8dcc0,
  boneShade: 0xb3a68a,
  torch: 0xf2a541,
  flame: 0xe8642c,
  flameCore: 0xfff3b0,
  blood: 0xc8324a,
  gold: 0xf7d154,
  moss: 0x5f8f3e,
  dusk: 0x7a4b8c,
  portal: 0x5fd3c9,
  portalPale: 0xd8fff8,
  white: 0xffffff,
} as const;
