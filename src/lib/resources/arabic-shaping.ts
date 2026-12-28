// Arabic text shaping for PDF output (browser runtime).
//
// The site ships IBM Plex Sans Arabic (OFL) as WOFF2 for the web. A PDF cannot
// use WOFF2, and a PDF viewer does not run a shaping engine, so Arabic glyphs
// would appear isolated and left-to-right. This module reconstructs contextual
// forms (isolated / final / initial / medial), folds lam-alef ligatures,
// reorders each run to visual (LTR) order, and mirrors brackets for RTL runs.
// It works on the Unicode Arabic Presentation Forms tables and emits one glyph
// per codepoint, which the PDF encoder maps to the embedded TrueType font.

// Forms per letter: [isolated, final, initial, medial]. A non-joining letter
// repeats its isolated/final form for the initial/medial slots; the join test
// below uses the dual-joining flag instead of the table.
const FORMS: Record<number, [number, number, number, number]> = {
  0x0621: [0xfe80, 0xfe80, 0xfe80, 0xfe80], // hamza (non-joining)
  0x0622: [0xfe81, 0xfe82, 0xfe81, 0xfe82],
  0x0623: [0xfe83, 0xfe84, 0xfe83, 0xfe84],
  0x0624: [0xfe85, 0xfe86, 0xfe85, 0xfe86],
  0x0625: [0xfe87, 0xfe88, 0xfe87, 0xfe88],
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c],
  0x0627: [0xfe8d, 0xfe8e, 0xfe8d, 0xfe8e],
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92],
  0x0629: [0xfe93, 0xfe94, 0xfe93, 0xfe94],
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98],
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c],
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0],
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4],
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8],
  0x062f: [0xfea9, 0xfeaa, 0xfea9, 0xfeaa],
  0x0630: [0xfeab, 0xfeac, 0xfeab, 0xfeac],
  0x0631: [0xfead, 0xfeae, 0xfead, 0xfeae],
  0x0632: [0xfeaf, 0xfeb0, 0xfeaf, 0xfeb0],
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4],
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8],
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc],
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0],
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4],
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8],
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc],
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0],
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4],
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8],
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc],
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0],
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4],
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8],
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec],
  0x0648: [0xfeed, 0xfeee, 0xfeed, 0xfeee],
  0x0649: [0xfeef, 0xfef0, 0xfeef, 0xfef0],
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4],
  0x0671: [0xfb50, 0xfb51, 0xfb50, 0xfb51],
  0x0679: [0xfb66, 0xfb67, 0xfb68, 0xfb69],
  0x067e: [0xfb56, 0xfb57, 0xfb58, 0xfb59],
  0x0686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d],
  0x0688: [0xfb88, 0xfb89, 0xfb88, 0xfb89],
  0x0691: [0xfb8c, 0xfb8d, 0xfb8c, 0xfb8d],
  0x0698: [0xfb8a, 0xfb8b, 0xfb8a, 0xfb8b],
  0x06a4: [0xfb6a, 0xfb6b, 0xfb6c, 0xfb6d],
  0x06a9: [0xfb8e, 0xfb8f, 0xfb90, 0xfb91],
  0x06af: [0xfb92, 0xfb93, 0xfb94, 0xfb95],
  0x06ba: [0xfb9e, 0xfb9f, 0xfb9e, 0xfb9f],
  0x06be: [0xfbae, 0xfbaf, 0xfbae, 0xfbaf],
  0x06c1: [0xfba6, 0xfba7, 0xfba8, 0xfba9],
  0x06cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff],
  0x06d2: [0xfbfa, 0xfbfb, 0xfbfa, 0xfbfb],
};

// Lam + Alef folds into one ligature: [isolated, final].
const LAM_ALEF: Record<number, [number, number]> = {
  0x0622: [0xfef5, 0xfef6],
  0x0623: [0xfef7, 0xfef8],
  0x0625: [0xfef9, 0xfefa],
  0x0627: [0xfefb, 0xfefc],
};

// Letters that connect to the following letter (always-joining family).
const JOINS_NEXT = new Set<number>([
  0x0626, 0x0628, 0x062a, 0x062b, 0x062c, 0x062d, 0x062e, 0x0633, 0x0634,
  0x0635, 0x0636, 0x0637, 0x0638, 0x0639, 0x063a, 0x0641, 0x0642, 0x0643,
  0x0644, 0x0645, 0x0646, 0x0647, 0x064a, 0x0679, 0x067e, 0x0686, 0x06a4,
  0x06a9, 0x06af, 0x06be, 0x06c1, 0x06cc,
]);

// Letters that accept a connection from the previous letter.
const JOINS_PREV = new Set<number>([
  ...JOINS_NEXT,
  0x0622, 0x0623, 0x0625, 0x0627, 0x0629, 0x062f, 0x0630, 0x0631, 0x0632,
  0x0648, 0x0649, 0x0688, 0x0691, 0x0698, 0x06ba, 0x06d2,
]);

export const TRANSPARENT = new Set<number>([
  ...Array.from({ length: 8 }, (_, i) => 0x064b + i), // tanween + harakat
  0x0670, 0x0653, 0x0654, 0x0655, 0x0656, 0x0657, 0x0658, 0x06df, 0x06e0,
]);

const isArabic = (cp: number) =>
  (cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0x0750 && cp <= 0x077f) ||
  (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff);

const isStrongRTL = (cp: number) => isArabic(cp) || (cp >= 0x0590 && cp <= 0x05ff);

const isLatin = (cp: number) =>
  (cp >= 0x30 && cp <= 0x39) || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) ||
  (cp >= 0x00c0 && cp <= 0x024f);

const MIRROR: Record<number, number> = {
  0x28: 0x29, 0x29: 0x28, 0x5b: 0x5d, 0x5d: 0x5b, 0x7b: 0x7d, 0x7d: 0x7b,
  0x3c: 0x3e, 0x3e: 0x3c, 0xab: 0xbb, 0xbb: 0xab, 0x2039: 0x203a, 0x203a: 0x2039,
};

interface Unit { cp: number; originalCp: number; source: string; index: number; drop: boolean }

export interface ShapedText {
  /** Glyph codepoints in logical extraction order. */
  logical: { cp: number; source: string; visualIndex: number }[];
  /** Glyph codepoints in visual left-to-right order. */
  visual: { cp: number; source: string; index: number }[];
  baseRTL: boolean;
}

/** Shape Arabic letters while retaining a mapping to their original text. */
export function shapeText(text: string): ShapedText {
  const units: Unit[] = Array.from(text).map((ch, index) => {
    const cp = ch.codePointAt(0)!;
    return { cp, originalCp: cp, source: ch, index, drop: false };
  });

  // 1) Contextual forms in logical order.
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const baseCp = unit.originalCp;
    if (TRANSPARENT.has(unit.originalCp) || !FORMS[unit.originalCp]) continue;
    let p = i - 1;
    while (p >= 0 && TRANSPARENT.has(units[p].originalCp)) p--;
    let n = i + 1;
    while (n < units.length && TRANSPARENT.has(units[n].originalCp)) n++;
    const prevCp = p >= 0 ? units[p].originalCp : 0;
    const nextCp = n < units.length ? units[n].originalCp : 0;
    const joinPrev = Boolean(prevCp && JOINS_NEXT.has(prevCp) && JOINS_PREV.has(baseCp));
    const joinNext = Boolean(nextCp && JOINS_NEXT.has(baseCp) && JOINS_PREV.has(nextCp));
    const form = FORMS[baseCp];
    unit.cp = form[joinPrev && joinNext ? 3 : joinPrev ? 1 : joinNext ? 2 : 0];
    // Lam-alef ligature: consume the following alef variant.
    if (baseCp === 0x0644 && joinNext && nextCp && LAM_ALEF[nextCp]) {
      const lig = LAM_ALEF[nextCp];
      unit.cp = lig[joinPrev ? 1 : 0];
      unit.source += units[n].source;
      units[n].drop = true;
    }
  }

  const glyphs = units.filter(u => !u.drop);

  // 2) Directional runs. Arabic letters are RTL, Latin/digits are LTR, and
  // neutral characters attach to the current run's direction.
  const runs: { kind: 'r' | 'l'; items: Unit[] }[] = [];
  let current: { kind: 'r' | 'l'; items: Unit[] } | null = null;
  const firstStrong = glyphs.find(u => isStrongRTL(u.originalCp) || isLatin(u.originalCp));
  const baseRTL = !firstStrong || isStrongRTL(firstStrong.originalCp);
  const pairedRtlBrackets = new Set<number>();
  if (!baseRTL) {
    const openingBrackets = new Set([0x28, 0x5b, 0x7b, 0xab, 0x2039]);
    const stack: { index: number; closing: number }[] = [];
    for (const [position, glyph] of glyphs.entries()) {
      const cp = glyph.originalCp;
      if (openingBrackets.has(cp)) {
        stack.push({ index: position, closing: MIRROR[cp] });
        continue;
      }
      const opening = stack.at(-1);
      if (!opening || opening.closing !== cp) continue;
      stack.pop();
      const firstInsideStrong = glyphs
        .slice(opening.index + 1, position)
        .find(item => isStrongRTL(item.originalCp) || isLatin(item.originalCp));
      if (firstInsideStrong && isStrongRTL(firstInsideStrong.originalCp)) {
        pairedRtlBrackets.add(glyphs[opening.index].index);
        pairedRtlBrackets.add(glyph.index);
      }
    }
  }
  for (const unit of glyphs) {
    let dir: 'r' | 'l';
    if (isStrongRTL(unit.originalCp) || pairedRtlBrackets.has(unit.index)) dir = 'r';
    else if (isLatin(unit.originalCp)) dir = 'l';
    else {
      const strongDirection = (candidate: Unit): 'r' | 'l' | undefined => {
        if (isStrongRTL(candidate.originalCp) || pairedRtlBrackets.has(candidate.index)) return 'r';
        if (isLatin(candidate.originalCp)) return 'l';
        return undefined;
      };
      const position = glyphs.indexOf(unit);
      let before: 'r' | 'l' | undefined;
      let after: 'r' | 'l' | undefined;
      for (let i = position - 1; i >= 0 && !before; i--) before = strongDirection(glyphs[i]);
      for (let i = position + 1; i < glyphs.length && !after; i++) after = strongDirection(glyphs[i]);
      dir = before && before === after ? before : (baseRTL ? 'r' : 'l');
    }
    if (!current || current.kind !== dir) {
      current = { kind: dir, items: [] };
      runs.push(current);
    }
    current.items.push(unit);
  }

  // 3) Reorder for the base direction; reverse glyphs inside RTL runs and
  // mirror brackets there.
  const visual: Unit[] = [];
  const ordered = baseRTL ? [...runs].reverse() : runs;
  for (const run of ordered) {
    const items = [...run.items];
    if (run.kind === 'r') {
      // Harakat follow their base letter in logical order. Move them before
      // that letter first, so reversing the RTL run leaves each mark after
      // the glyph it belongs to in visual order.
      for (let i = 1; i < items.length; i++) {
        if (!TRANSPARENT.has(items[i].originalCp) || !isArabic(items[i - 1].originalCp)) continue;
        items.splice(i - 1, 0, items.splice(i, 1)[0]);
      }
      items.reverse();
    }
    for (const item of items) {
      let cp = item.cp;
      if (run.kind === 'r' && MIRROR[cp]) cp = MIRROR[cp];
      visual.push({ ...item, cp });
    }
  }
  const visualIndexBySource = new Map(visual.map((item, visualIndex) => [item.index, visualIndex]));
  return {
    logical: glyphs.map(({ cp, source, index }) => ({ cp, source, visualIndex: visualIndexBySource.get(index) ?? 0 })),
    visual: visual.map(({ cp, source, index }) => ({ cp, source, index })),
    baseRTL,
  };
}

/** Shape a string and return visually ordered glyphs (LTR). */
export function shapeToVisual(text: string): string {
  return shapeText(text).visual.map(({ cp }) => String.fromCodePoint(cp)).join('');
}

/** Map a presentation-form glyph back to the underlying logical Unicode. */
export function logicalForPresentationForm(cp: number): string | undefined {
  for (const [base, forms] of Object.entries(FORMS)) {
    if (forms.includes(cp)) return String.fromCodePoint(Number(base));
  }
  for (const [alef, forms] of Object.entries(LAM_ALEF)) {
    if (forms.includes(cp)) return String.fromCodePoint(0x0644, Number(alef));
  }
  return undefined;
}

/** Is the string predominantly Arabic? */
export function isArabicText(text: string): boolean {
  let rtl = 0; let latin = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (isStrongRTL(cp)) rtl++;
    else if (isLatin(cp)) latin++;
  }
  return rtl > latin;
}

/** Does the string contain any Arabic letter? */
export function hasArabic(text: string): boolean {
  for (const ch of text) {
    if (isStrongRTL(ch.codePointAt(0)!)) return true;
  }
  return false;
}
