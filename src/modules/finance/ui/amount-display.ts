import { money } from '../domain/money';

export const accountColors = {
  '#7a9c8c': '#246a54',
  '#9eabc3': '#365b96',
  '#6eaaa6': '#167b80',
  '#b3a1bb': '#754b8e',
  '#c79586': '#a7493b',
  '#c5ad74': '#826010',
};

export const accountColorPalette: readonly { hex: string; name: string }[] = [
  { hex: '#246a54', name: 'Verde petróleo' },
  { hex: '#365b96', name: 'Azul ardósia' },
  { hex: '#167b80', name: 'Azul-petróleo' },
  { hex: '#754b8e', name: 'Ameixa' },
  { hex: '#a7493b', name: 'Terracota' },
  { hex: '#826010', name: 'Ocre' },
  { hex: '#3d6b35', name: 'Verde musgo' },
  { hex: '#8c3b5c', name: 'Bordo' },
];

export const accountColor = (color: string) =>
  accountColors[color.toLowerCase() as keyof typeof accountColors] ?? color;

function parseHexRgb(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = match[1];
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return 0;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function isReadableAccountColor(hex: string): boolean {
  return contrastRatio(hex, '#fbfcfa') >= 4.5 && contrastRatio(hex, '#ffffff') >= 4.5;
}

export const isLongAmount = (amount: number | null) => amount !== null && money(amount).length > 13;
