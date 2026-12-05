/** Shared mobile-first design metrics (React Native Web logical pixels).
 * Avoid one-off spacing and font sizing in shared Web containers.
 * 4px base grid; visual sizes remain responsive to the user-selected font scale.
 */
export const WEB_SPACE = {
  xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32,
} as const;

export const WEB_TYPE = {
  heroTitle: 25, heroCompact: 24, heroWide: 29, pageTitle: 21, sectionTitle: 21,
  cardTitle: 16, body: 14, secondary: 13, caption: 12,
  calendarMonth: 20, calendarWeekday: 12, calendarDay: 14,
  input: 16, eyebrow: 11,
} as const;

export const WEB_LINE = { caption: 16, secondary: 18, body: 20, cardTitle: 22, sectionTitle: 28, heroCompact: 30, heroWide: 32 } as const;
export const WEB_WEIGHT = { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' } as const;

export const webFontSize = (size: number, fontScale: number) =>
  Math.round(size * fontScale / 100 * 10) / 10;

/** Web optical baseline only; do not persist this multiplier to account appearance. */
export const WEB_TEXT_BASELINE = 1.05;
export const webTextBaseline = (size:number) => Math.round(size*WEB_TEXT_BASELINE*10)/10;

/** Bloom UI Kit V1: shared geometry, independent of theme palette. */
export const BLOOM_UI = {
  button: { compact: 44, standard: 48, large: 56, radius: 16 },
  input: { height: 48, radius: 12, multilineHeight: 106 },
  dialog: { maxWidth: 420, sheetMaxHeight: '85%' },
  dock: { labelSize: 10, labelLine: 13, trackRadius: 34, narrowWidth: 440, wrapScale: 115 },
  article: { previewWidth: 218, coverSize: 84 },
  skeleton: { widths: ['70%', '92%', '48%'] },
  card: { radius: 20, momentRadius: 24 },
  toast: { radius: 16, enterMs: 200, top: 42 },
  layout: { screenPadding: WEB_SPACE.md, cardPadding: WEB_SPACE.md, sectionGap: WEB_SPACE.xl, rowGap: WEB_SPACE.sm, labelGap: WEB_SPACE.xxs, bottomReserve: 120 },
  icon: { touch: 44, tile: 42 },
  dashboard: { statRadius: 20, dateRadius: 12, badgeRadius: 10, recentCardWidth: 160, recentCoverHeight: 104 },
} as const;
