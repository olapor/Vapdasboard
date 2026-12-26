import { ellipse, heart, star } from './paths';
import type { Drawing, Stroke } from './paths';

const INK = '#3b2410';
const RED = '#f0413c';
const GOLD = '#ffc83d';

const line = (d: string, stroke = INK, width = 5): Stroke => ({ d, stroke, width });
const face = (...strokes: Stroke[]): Stroke[] => [
  { d: ellipse(50, 50, 45), fill: GOLD, stroke: '#e39a14', width: 3 },
  ...strokes,
];
const eyes: Stroke[] = [
  { d: ellipse(34, 42, 5, 7), fill: INK },
  { d: ellipse(66, 42, 5, 7), fill: INK },
];
const smile = line('M28 60Q50 84 72 60');
const tear = (x: number, y: number): Stroke => ({
  d: `M${x} ${y}C${x + 8} ${y + 12} ${x + 7} ${y + 20} ${x} ${y + 20}C${x - 7} ${y + 20} ${x - 8} ${y + 12} ${x} ${y}Z`,
  fill: '#5bb8f5',
});
const openMouth: Stroke[] = [
  { d: 'M25 55H75Q73 83 50 83Q27 83 25 55Z', fill: '#7a1f2b' },
  { d: 'M36 77Q50 66 64 77Q58 83 50 83Q42 83 36 77Z', fill: '#ff7d86' },
];
const badge = (fill: string, mark: Stroke): Stroke[] => [
  { d: star(50, 50, 12, 47, 40), fill, stroke: fill, width: 5 },
  mark,
];

/** Pegatinas dibujadas para FRAMECUT, sobre un cuadro de 100 × 100. */
const STICKERS = {
  smile: face(...eyes, smile),
  laugh: face(
    line('M24 44Q33 30 42 44'),
    line('M58 44Q67 30 76 44'),
    ...openMouth,
    tear(17, 46),
    tear(83, 46),
  ),
  love: face(
    { d: heart(32, 40, 13), fill: RED },
    { d: heart(68, 40, 13), fill: RED },
    ...openMouth,
  ),
  stars: face(
    { d: star(32, 40, 5, 15, 6.5), fill: '#ff7a1a' },
    { d: star(68, 40, 5, 15, 6.5), fill: '#ff7a1a' },
    ...openMouth,
  ),
  cool: face(
    { d: 'M12 34H88L84 50Q81 61 68 61Q55 61 53 46H47Q45 61 32 61Q19 61 16 50Z', fill: '#1c1c1c' },
    line('M22 40L30 40', '#ffffff', 4),
    line('M60 40L68 40', '#ffffff', 4),
    line('M34 72Q54 82 68 68'),
  ),
  wink: face({ d: ellipse(34, 42, 5, 7), fill: INK }, line('M58 44Q67 34 76 44'), smile, {
    d: 'M52 72Q64 68 66 65L69 78Q68 88 60 87Q53 85 52 72Z',
    fill: '#ff7d86',
  }),
  wow: face(
    { d: ellipse(33, 42, 7, 9), fill: INK },
    { d: ellipse(67, 42, 7, 9), fill: INK },
    line('M24 26Q32 19 41 25', INK, 4),
    line('M59 25Q68 19 76 26', INK, 4),
    { d: ellipse(50, 71, 10, 13), fill: '#7a1f2b' },
  ),
  sad: face(...eyes, line('M31 74Q50 56 69 74'), tear(70, 50)),
  angry: [
    { d: ellipse(50, 50, 45), fill: '#ff6b45', stroke: '#cf3f1f', width: 3 },
    { d: ellipse(35, 47, 5, 6), fill: INK },
    { d: ellipse(65, 47, 5, 6), fill: INK },
    line('M22 31L43 41'),
    line('M78 31L57 41'),
    line('M32 74Q50 58 68 74'),
  ],
  fire: [
    {
      d: 'M52 3C58 22 84 34 84 63A34 34 0 0 1 16 63C16 48 25 42 28 27C35 33 39 38 41 43C46 32 44 16 52 3Z',
      fill: '#ff6420',
    },
    {
      d: 'M52 40C56 54 70 58 70 74A20 20 0 0 1 30 74C30 64 37 61 39 53C43 56 45 58 46 61C50 55 49 48 52 40Z',
      fill: '#ffb52b',
    },
    { d: 'M51 66C54 74 60 76 60 84A10 10 0 0 1 40 84C40 77 48 74 51 66Z', fill: '#fff0a6' },
  ],
  heart: [{ d: heart(50, 51, 45), fill: RED }, line('M20 38Q21 24 32 21', '#ffb3b0', 6)],
  hearts: [
    { d: heart(36, 60, 30), fill: '#ff5c8a' },
    { d: heart(74, 32, 20), fill: '#ff86a9' },
    { d: heart(80, 78, 13), fill: '#ffb0c7' },
  ],
  star: [
    { d: star(50, 53, 5, 47, 21), fill: GOLD, stroke: '#f0a010', width: 5 },
    line('M36 44L46 41', '#fff2c0', 5),
  ],
  sparkles: [
    { d: 'M42 12Q46 46 80 50Q46 54 42 88Q38 54 4 50Q38 46 42 12Z', fill: '#ffd84a' },
    { d: 'M78 6Q80 20 94 22Q80 24 78 38Q76 24 62 22Q76 20 78 6Z', fill: '#ffe98f' },
    { d: 'M80 64Q82 76 94 78Q82 80 80 92Q78 80 66 78Q78 76 80 64Z', fill: '#ffe98f' },
  ],
  bolt: [{ d: 'M58 3L16 56H44L36 97L84 40H54Z', fill: '#ffd21f', stroke: '#e79a00', width: 4 }],
  crown: [
    { d: 'M8 26L30 48L50 14L70 48L92 26L84 82H16Z', fill: GOLD, stroke: '#d98f0a', width: 4 },
    { d: ellipse(8, 24, 6), fill: '#ffe08a' },
    { d: ellipse(50, 13, 7), fill: '#ffe08a' },
    { d: ellipse(92, 24, 6), fill: '#ffe08a' },
    { d: ellipse(50, 66, 7), fill: RED },
    { d: ellipse(29, 67, 5), fill: '#4aa3ff' },
    { d: ellipse(71, 67, 5), fill: '#4aa3ff' },
  ],
  like: [
    {
      d: 'M36 46L50 10Q63 9 62 26L59 40H82Q93 42 90 53L81 84Q79 91 70 91H36Z',
      fill: GOLD,
      stroke: '#d98f0a',
      width: 3,
    },
    { d: 'M10 44H32V93H10Z', fill: '#3d8bff', stroke: '#2166cc', width: 3 },
  ],
  bell: [
    {
      d: 'M50 8Q58 8 58 16Q78 22 78 48Q78 66 90 74V78H10V74Q22 66 22 48Q22 22 42 16Q42 8 50 8Z',
      fill: GOLD,
      stroke: '#d98f0a',
      width: 3,
    },
    { d: 'M38 82H62Q60 94 50 94Q40 94 38 82Z', fill: '#d98f0a' },
    line('M6 34Q6 20 16 10', RED, 5),
    line('M94 34Q94 20 84 10', RED, 5),
  ],
  look: [
    { d: ellipse(28, 50, 22, 32), fill: '#ffffff', stroke: '#2b2b2b', width: 4 },
    { d: ellipse(72, 50, 22, 32), fill: '#ffffff', stroke: '#2b2b2b', width: 4 },
    { d: ellipse(37, 54, 10, 14), fill: '#2b2b2b' },
    { d: ellipse(81, 54, 10, 14), fill: '#2b2b2b' },
    { d: ellipse(40, 48, 3.5), fill: '#ffffff' },
    { d: ellipse(84, 48, 3.5), fill: '#ffffff' },
  ],
  yes: badge('#26a65b', line('M29 52L44 67L72 36', '#ffffff', 10)),
  no: badge('#e0322b', line('M34 34L66 66M66 34L34 66', '#ffffff', 10)),
  warning: [
    { d: 'M50 10L94 88H6Z', fill: '#ffcf24', stroke: '#1c1c1c', width: 6 },
    line('M50 38V60', '#1c1c1c', 9),
    { d: ellipse(50, 75, 5.5), fill: '#1c1c1c' },
  ],
  idea: [
    {
      d: 'M50 6A32 32 0 0 1 68 64Q64 68 64 74H36Q36 68 32 64A32 32 0 0 1 50 6Z',
      fill: '#ffe05c',
      stroke: '#e0a800',
      width: 3,
    },
    line('M40 40L46 48L54 48L60 40', '#e0a800', 4),
    line('M50 48V72', '#e0a800', 4),
    { d: 'M37 78H63V86Q60 95 50 95Q40 95 37 86Z', fill: '#8c96a3' },
  ],
  play: [
    { d: ellipse(50, 50, 45), fill: '#ffb020' },
    { d: 'M39 28L74 50L39 72Z', fill: '#1c1200', stroke: '#1c1200', width: 5 },
  ],
  camera: [
    {
      d: 'M12 26H30L37 14H63L70 26H88Q94 26 94 32V80Q94 86 88 86H12Q6 86 6 80V32Q6 26 12 26Z',
      fill: '#4b5563',
    },
    { d: ellipse(50, 55, 23), fill: '#e8edf2' },
    { d: ellipse(50, 55, 16), fill: '#2b6cb0' },
    { d: ellipse(44, 49, 5), fill: '#bfe0ff' },
    { d: ellipse(80, 38, 4), fill: RED },
  ],
  music: [
    line('M36 76V20L82 10V66', '#8b5cf6', 8),
    { d: ellipse(25, 78, 15, 11), fill: '#8b5cf6' },
    { d: ellipse(71, 68, 15, 11), fill: '#8b5cf6' },
    line('M36 36L82 26', '#8b5cf6', 8),
  ],
  pin: [
    { d: 'M50 96C32 70 18 56 18 37A32 32 0 0 1 82 37C82 56 68 70 50 96Z', fill: RED },
    { d: ellipse(50, 37, 13), fill: '#ffffff' },
  ],
  gift: [
    { d: 'M12 46H88V94H12Z', fill: '#e0457b' },
    { d: 'M6 30H94V48H6Z', fill: '#f2689a' },
    { d: 'M42 30H58V94H42Z', fill: '#ffd84a' },
    line('M50 30C20 32 22 4 38 8Q48 12 50 30C52 12 62 4 70 8C82 16 72 32 50 30', '#ffd84a', 6),
  ],
  trophy: [
    line('M26 20H10Q10 46 32 48M74 20H90Q90 46 68 48', '#e0a013', 6),
    { d: 'M24 8H76V34Q76 60 50 62Q24 60 24 34Z', fill: GOLD, stroke: '#e0a013', width: 3 },
    { d: 'M45 60H55V78H45Z', fill: '#e0a013' },
    { d: 'M30 78H70V92H30Z', fill: '#6b4a2b' },
    { d: star(50, 33, 5, 14, 6), fill: '#fff4cc' },
  ],
  party: [
    { d: 'M8 94L32 34L66 68Z', fill: '#ffb020', stroke: '#d98f0a', width: 3 },
    line('M20 64L36 80', '#e0457b', 6),
    line('M42 30Q36 18 46 6', '#3d8bff', 5),
    line('M58 42Q72 40 70 24Q70 14 82 14', '#e0457b', 5),
    line('M70 58Q80 50 94 58', '#26a65b', 5),
    { d: ellipse(60, 16, 4), fill: '#ffd84a' },
    { d: ellipse(88, 34, 5), fill: '#8b5cf6' },
    { d: ellipse(84, 76, 4), fill: RED },
    { d: 'M24 14H33V23H24Z', fill: '#26a65b' },
  ],
  sun: [
    { d: star(50, 50, 12, 48, 34), fill: '#ffa51f' },
    { d: ellipse(50, 50, 28), fill: '#ffd84a' },
  ],
  rainbow: [
    line('M10 76A40 40 0 0 1 90 76', RED, 8),
    line('M18 76A32 32 0 0 1 82 76', '#ffb020', 8),
    line('M26 76A24 24 0 0 1 74 76', '#2fae62', 8),
    line('M34 76A16 16 0 0 1 66 76', '#3d8bff', 8),
    { d: `${ellipse(12, 80, 11)}${ellipse(26, 82, 9)}`, fill: '#ffffff' },
    { d: `${ellipse(88, 80, 11)}${ellipse(74, 82, 9)}`, fill: '#ffffff' },
  ],
} satisfies Record<string, Stroke[]>;

export type StickerName = keyof typeof STICKERS;
export const STICKER_NAMES = Object.keys(STICKERS) as StickerName[];

export const stickerDrawing = (name: string): Drawing | undefined =>
  Object.hasOwn(STICKERS, name)
    ? { width: 100, height: 100, strokes: STICKERS[name as StickerName] }
    : undefined;
