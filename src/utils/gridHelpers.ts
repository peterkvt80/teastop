import type {
  TeletextColor,
  TeletextFgColor,
  TeletextRow,
  TeletextRun,
} from '../types/teletext';

export const GRID_COLS = 40;
export const GRID_ROWS = 24;

// Common SAA5050 6-bit sixel constants (bits: 0=TL, 1=TR, 2=ML, 3=MR, 4=BL, 5=BR)
export const SIXEL_EMPTY = 0b000000;
export const SIXEL_TOP = 0b000011;
export const SIXEL_MID = 0b001100;
export const SIXEL_BOT = 0b110000;
export const SIXEL_LEFT = 0b010101;
export const SIXEL_RIGHT = 0b101010;
export const SIXEL_FULL = 0b111111;

const ALPHA_CODE: Record<TeletextFgColor, number> = {
  red: 0x01,
  green: 0x02,
  yellow: 0x03,
  blue: 0x04,
  magenta: 0x05,
  cyan: 0x06,
  white: 0x07,
};

const MOSAIC_CODE: Record<TeletextFgColor, number> = {
  red: 0x11,
  green: 0x12,
  yellow: 0x13,
  blue: 0x14,
  magenta: 0x15,
  cyan: 0x16,
  white: 0x17,
};

export type TeletextToken =
  | {
      op: 'alpha';
      fg: TeletextFgColor;
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isFastext?: boolean;
      isMenuItem?: boolean;
    }
  | {
      op: 'mosaic';
      fg: TeletextFgColor;
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isMenuItem?: boolean;
    }
  | {
      op: 'newBg';
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isFastext?: boolean;
      isMenuItem?: boolean;
    }
  | {
      op: 'blackBg';
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isMenuItem?: boolean;
    }
  | {
      op: 'separated';
      value: boolean;
    }
  | {
      op: 'doubleHeight';
      value: boolean;
    }
  | {
      op: 'text';
      text: string;
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isFastext?: boolean;
      isMenuItem?: boolean;
      inputField?: TeletextRun['inputField'];
    }
  | {
      op: 'sixels';
      masks: number[];
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isMenuItem?: boolean;
    };

export const ttx = {
  alpha: (
    fg: TeletextFgColor,
    opts?: {
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isFastext?: boolean;
      isMenuItem?: boolean;
    }
  ): TeletextToken => ({
    op: 'alpha',
    fg,
    ...opts,
  }),
  mosaic: (
    fg: TeletextFgColor,
    opts?: {
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isMenuItem?: boolean;
    }
  ): TeletextToken => ({
    op: 'mosaic',
    fg,
    ...opts,
  }),
  newBg: (opts?: {
    action?: TeletextRun['action'];
    ariaLabel?: string;
    isFastext?: boolean;
    isMenuItem?: boolean;
  }): TeletextToken => ({
    op: 'newBg',
    ...opts,
  }),
  blackBg: (opts?: {
    action?: TeletextRun['action'];
    ariaLabel?: string;
    isMenuItem?: boolean;
  }): TeletextToken => ({
    op: 'blackBg',
    ...opts,
  }),
  separated: (value: boolean): TeletextToken => ({
    op: 'separated',
    value,
  }),
  doubleHeight: (value: boolean): TeletextToken => ({
    op: 'doubleHeight',
    value,
  }),
  text: (
    text: string,
    opts?: {
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isFastext?: boolean;
      isMenuItem?: boolean;
      inputField?: TeletextRun['inputField'];
    }
  ): TeletextToken => ({
    op: 'text',
    text,
    ...opts,
  }),
  sixels: (
    masks: number[],
    opts?: {
      action?: TeletextRun['action'];
      ariaLabel?: string;
      isMenuItem?: boolean;
    }
  ): TeletextToken => ({
    op: 'sixels',
    masks,
    ...opts,
  }),
};

/**
 * Compiles a sequence of Level 1 Teletext spacing-attribute control codes and data
 * into a 40-column row following Set-At / Set-After hardware timing:
 * - Row starts with: fg = white, bg = black, separated = false
 * - alpha/mosaic colour codes: Set-After (consume 1 space in current bg, change fg for next cell)
 * - newBg / blackBg / separated: Set-At (take effect immediately at that cell, consume 1 space)
 */
export function compileTeletextRow(
  tokens: TeletextToken[],
  doubleHeightHalf: 'top' | 'bottom' = 'top'
): TeletextRow {
  let fg: TeletextFgColor = 'white';
  let bg: TeletextColor = 'black';
  let separated = false;
  let isDoubleHeight = false;
  const runs: TeletextRun[] = [];
  let remaining = GRID_COLS;

  const pushRun = (run: TeletextRun) => {
    if (remaining <= 0) return;
    const len = run.sixels ? run.sixels.length : run.text.length;
    if (len <= 0) return;
    if (len <= remaining) {
      runs.push(run);
      remaining -= len;
    } else {
      runs.push({
        ...run,
        text: run.text.slice(0, remaining),
        sixels: run.sixels ? run.sixels.slice(0, remaining) : undefined,
      });
      remaining = 0;
    }
  };

  for (const token of tokens) {
    if (remaining <= 0) break;

    switch (token.op) {
      case 'alpha':
      case 'mosaic': {
        // Set-After: renders 1 space in existing bg, updates fg for next column
        pushRun({
          text: ' ',
          fg,
          bg,
          code: token.op === 'alpha' ? ALPHA_CODE[token.fg] : MOSAIC_CODE[token.fg],
          doubleHeight: isDoubleHeight ? doubleHeightHalf : undefined,
          action: token.action,
          ariaLabel: token.ariaLabel,
          isFastext: token.op === 'alpha' ? token.isFastext : undefined,
          isMenuItem: token.isMenuItem,
        });
        fg = token.fg;
        break;
      }
      case 'newBg': {
        // Set-At: immediately sets bg to current fg at this cell
        bg = fg;
        pushRun({
          text: ' ',
          fg,
          bg,
          code: 0x1d,
          doubleHeight: isDoubleHeight ? doubleHeightHalf : undefined,
          action: token.action,
          ariaLabel: token.ariaLabel,
          isFastext: token.isFastext,
          isMenuItem: token.isMenuItem,
        });
        break;
      }
      case 'blackBg': {
        // Set-At: immediately sets bg to black at this cell
        bg = 'black';
        pushRun({
          text: ' ',
          fg,
          bg,
          code: 0x1c,
          doubleHeight: isDoubleHeight ? doubleHeightHalf : undefined,
          action: token.action,
          ariaLabel: token.ariaLabel,
          isMenuItem: token.isMenuItem,
        });
        break;
      }
      case 'separated': {
        // Set-At: immediately toggles separated sixels at this cell
        separated = token.value;
        pushRun({
          text: ' ',
          fg,
          bg,
          code: token.value ? 0x1a : 0x19,
        });
        break;
      }
      case 'doubleHeight': {
        // Set-After: renders 1 space in existing bg, toggles double-height from next column
        pushRun({
          text: ' ',
          fg,
          bg,
          code: token.value ? 0x0d : 0x0c,
          doubleHeight: isDoubleHeight ? doubleHeightHalf : undefined,
        });
        isDoubleHeight = token.value;
        break;
      }
      case 'text': {
        pushRun({
          text: token.text,
          fg,
          bg,
          doubleHeight: isDoubleHeight ? doubleHeightHalf : undefined,
          action: token.action,
          ariaLabel: token.ariaLabel,
          isFastext: token.isFastext,
          isMenuItem: token.isMenuItem,
          inputField: token.inputField,
        });
        break;
      }
      case 'sixels': {
        pushRun({
          text: ' '.repeat(token.masks.length),
          sixels: token.masks,
          separated,
          fg,
          bg,
          action: token.action,
          ariaLabel: token.ariaLabel,
          isMenuItem: token.isMenuItem,
        });
        break;
      }
    }
  }

  if (remaining > 0) {
    runs.push({
      text: ' '.repeat(remaining),
      fg,
      bg,
    });
  }

  return runs;
}

export function fitText(text: string, width: number, padChar = ' '): string {
  const clean = text.replace(/[\r\n]+/g, ' ');
  if (clean.length === width) return clean;
  if (clean.length > width) return clean.slice(0, width);
  return clean + padChar.repeat(width - clean.length);
}

export function centerText(text: string, width = GRID_COLS, padChar = ' '): string {
  const clean = text.slice(0, width);
  const left = Math.floor((width - clean.length) / 2);
  const right = width - clean.length - left;
  return padChar.repeat(left) + clean + padChar.repeat(right);
}

export function blankRow(): TeletextRow {
  return [{ text: ' '.repeat(GRID_COLS), fg: 'white', bg: 'black' }];
}

export function textRow(
  text: string,
  fg: TeletextFgColor = 'white',
  bg: TeletextColor = 'black',
  action?: TeletextRun['action'],
  ariaLabel?: string
): TeletextRow {
  if (bg === 'black') {
    if (fg === 'white') {
      return compileTeletextRow([
        ttx.text(fitText(text, GRID_COLS), { action, ariaLabel }),
      ]);
    }
    return compileTeletextRow([
      ttx.alpha(fg, { action, ariaLabel }),
      ttx.text(fitText(text, GRID_COLS - 1), { action, ariaLabel }),
    ]);
  }
  return compileTeletextRow([
    ttx.alpha(bg),
    ttx.newBg({ action, ariaLabel }),
    ttx.alpha(fg, { action, ariaLabel }),
    ttx.text(fitText(text, 35) + ' ', { action, ariaLabel }),
    ttx.blackBg(),
  ]);
}

export function bannerBarRow(
  text: string,
  fg: TeletextFgColor,
  bg: TeletextFgColor
): TeletextRow {
  return compileTeletextRow([
    ttx.alpha(bg),
    ttx.newBg(),
    ttx.alpha(fg),
    ttx.text(fitText(text, 35) + ' '),
    ttx.blackBg(),
  ]);
}

/**
 * Builds a 2-row Level 1 Teletext double-height banner filling rows 1 and 2.
 * Control code sequence: [col 0: black (alpha bg)] [col 1: bg (newBg)]
 * [col 2: bg (doubleHeight)] [col 3: bg (alpha fg)] [cols 4..37: 34 text chars]
 * [col 38: trailing bg space] [col 39: black (blackBg)]
 */
export function doubleHeightBannerRows(
  text: string,
  fg: TeletextFgColor = 'yellow',
  bg: TeletextFgColor = 'blue'
): [TeletextRow, TeletextRow] {
  const tokens: TeletextToken[] = [
    ttx.alpha(bg),
    ttx.newBg(),
    ttx.doubleHeight(true),
    ttx.alpha(fg),
    ttx.text(fitText(text, 34) + ' '),
    ttx.blackBg(),
  ];
  return [
    compileTeletextRow(tokens, 'top'),
    compileTeletextRow(tokens, 'bottom'),
  ];
}

/**
 * Encodes 3 lines of '#' / '.' sub-pixels into a list of 6-bit SAA5050 sixel masks.
 */
export function bitmapToSixelMasks(
  row0: string,
  row1: string,
  row2: string
): number[] {
  const pixelWidth = Math.max(row0.length, row1.length, row2.length);
  const cellCount = Math.ceil(pixelWidth / 2);
  const sixels: number[] = [];

  for (let c = 0; c < cellCount; c++) {
    const x0 = c * 2;
    const x1 = x0 + 1;
    let mask = 0;
    if (row0[x0] === '#') mask |= 1;
    if (row0[x1] === '#') mask |= 2;
    if (row1[x0] === '#') mask |= 4;
    if (row1[x1] === '#') mask |= 8;
    if (row2[x0] === '#') mask |= 16;
    if (row2[x1] === '#') mask |= 32;
    sixels.push(mask);
  }

  return sixels;
}

/**
 * Renders a 40-column SAA5050 sixel mosaic divider using spacing control codes.
 * Col 0: Mosaic colour code (black bg), Col 1: Optional separated-graphics code, Cols 1..38: sixels.
 */
export function mosaicDividerRow(
  fg: TeletextFgColor = 'cyan',
  separated = false
): TeletextRow {
  if (separated) {
    const masks = Array.from({ length: 38 }, (_, idx) =>
      idx % 2 === 0 ? SIXEL_TOP | SIXEL_MID : SIXEL_MID | SIXEL_BOT
    );
    return compileTeletextRow([
      ttx.mosaic(fg),
      ttx.separated(true),
      ttx.sixels(masks),
    ]);
  }
  const masks = Array.from({ length: 38 }, (_, idx) =>
    idx % 2 === 0 ? SIXEL_TOP | SIXEL_MID : SIXEL_MID | SIXEL_BOT
  );
  return compileTeletextRow([
    ttx.mosaic(fg),
    ttx.text(' '),
    ttx.sixels(masks),
  ]);
}

/**
 * Builds an authentic Teletext index row using spacing control codes:
 * [AlphaTitle] TITLE [AlphaWhite] ......Description [AlphaYellow] 101
 */
export function indexEntryRow(opts: {
  title: string;
  desc: string;
  page: string;
  titleColor?: TeletextFgColor;
  descColor?: TeletextFgColor;
  pageColor?: TeletextFgColor;
  actionPage?: string;
  actionUrl?: string;
}): TeletextRow {
  const titleColor = opts.titleColor ?? 'cyan';
  const titleStr = opts.title.slice(0, 14);
  const pageStr = opts.page.slice(0, 3).padStart(3, '0');
  const descStr = opts.desc.slice(0, 18);
  const titleCodeCols = titleColor === 'white' ? 0 : 1;
  // titleCodeCols + title + 1 (alpha desc) + dots (>=2) + desc + 1 (alpha page) + 3 (page) = 40
  const used = titleCodeCols + titleStr.length + 1 + descStr.length + 1 + 3;
  const dotsLen = Math.max(2, GRID_COLS - used);
  const dotsStr = '.'.repeat(dotsLen);

  const targetPage = opts.actionPage ?? pageStr;
  const pageAction: TeletextRun['action'] = { type: 'page', page: targetPage };
  const mainAction: TeletextRun['action'] = opts.actionUrl
    ? { type: 'url', url: opts.actionUrl }
    : pageAction;
  const mainAria = opts.actionUrl
    ? `Open live ${opts.title}: ${opts.actionUrl}`
    : `Open page ${targetPage}: ${opts.title} - ${opts.desc}`;
  const pageAria = `Open info page ${targetPage} for ${opts.title}`;

  const tokens: TeletextToken[] = [];
  if (titleColor !== 'white') {
    tokens.push(ttx.alpha(titleColor, { action: mainAction, ariaLabel: mainAria }));
  }
  tokens.push(
    ttx.text(titleStr, { action: mainAction, ariaLabel: mainAria }),
    ttx.alpha(opts.descColor ?? 'white', { action: mainAction, ariaLabel: mainAria }),
    ttx.text(dotsStr + descStr, { action: mainAction, ariaLabel: mainAria }),
    ttx.alpha(opts.pageColor ?? 'yellow', { action: pageAction, ariaLabel: pageAria }),
    ttx.text(pageStr, { action: pageAction, ariaLabel: pageAria })
  );

  return compileTeletextRow(tokens);
}

export function buildHeaderRow(opts: {
  indicatorText: string;
  indicatorFg: TeletextFgColor;
  currentPage: string;
  subpageLabel?: string;
  clock: string;
  onClickIndicatorAction: TeletextRun['action'];
}): TeletextRow {
  // Cols 0..7 (8 chars): reserved page number / tuner indicator.
  // White starts directly in col 0; coloured text uses 1 alpha code + 7 chars = 8 cols.
  const indicatorOpts = {
    action: opts.onClickIndicatorAction,
    ariaLabel: 'Enter 3-digit page number or return to P100',
  };
  const indicatorTokens: TeletextToken[] =
    opts.indicatorFg === 'white'
      ? [ttx.text(fitText(opts.indicatorText, 8), indicatorOpts)]
      : [
          ttx.alpha(opts.indicatorFg, indicatorOpts),
          ttx.text(fitText(opts.indicatorText, 7), indicatorOpts),
        ];

  // Cols 8..39 (32 chars): caption starts at col 8:
  // 1 (alpha cyan) + 13 (TEASTOP.CO.UK) + 1 (alpha white) + 3 (100) + 1 (alpha green) + 4 (sub) + 1 (alpha yellow) + 8 (clock) = 32
  return compileTeletextRow([
    ...indicatorTokens,
    ttx.alpha('cyan', {
      action: { type: 'page', page: '100' },
      ariaLabel: 'Return to P100 Index',
    }),
    ttx.text('TEASTOP.CO.UK', {
      action: { type: 'page', page: '100' },
      ariaLabel: 'Return to P100 Index',
    }),
    ttx.alpha('white'),
    ttx.text(fitText(opts.currentPage, 3)),
    ttx.alpha('green'),
    ttx.text(fitText(opts.subpageLabel ?? '', 4)),
    ttx.alpha('yellow'),
    ttx.text(fitText(opts.clock, 8)),
  ]);
}

export interface FastextItem {
  label: string;
  fg: TeletextFgColor;
  bg: TeletextFgColor;
  action: TeletextRun['action'];
  ariaLabel?: string;
}

export function buildFastextRow(
  items: [FastextItem, FastextItem, FastextItem, FastextItem]
): TeletextRow {
  // Slot widths: 7, 7, 5, 6 (with spacing codes: 10 + 11 + 9 + 10 = 40)
  const widths = [7, 7, 5, 6];
  const tokens: TeletextToken[] = [];

  items.forEach((item, idx) => {
    const label = centerText(item.label, widths[idx]);
    const opts = {
      action: item.action,
      ariaLabel: item.ariaLabel ?? item.label,
      isFastext: true,
    };
    if (idx > 0) {
      tokens.push(ttx.blackBg());
    }
    tokens.push(ttx.alpha(item.bg));
    tokens.push(ttx.newBg(opts));
    tokens.push(ttx.alpha(item.fg, opts));
    tokens.push(ttx.text(label, opts));
  });

  return compileTeletextRow(tokens);
}

/**
 * Word-wraps a string into lines of up to maxWidth chars.
 */
export function wrapWords(text: string, maxWidth = 38): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxWidth);
    } else if (current.length + 1 + word.length <= maxWidth) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word.slice(0, maxWidth);
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Pads a list of TeletextRows to targetCount rows.
 */
export function padRowsTo(rows: TeletextRow[], targetCount: number): TeletextRow[] {
  const out = rows.slice(0, targetCount);
  while (out.length < targetCount) {
    out.push(blankRow());
  }
  return out;
}

export function formatTeletextClock(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}/${ss}`;
}

export interface WrappedLineRange {
  start: number;
  end: number;
  text: string;
}

/**
 * Word-wraps text into contiguous index ranges of up to `width` characters each.
 * Every character index 0..text.length maps cleanly to a line and column.
 */
export function layoutNotesLines(text: string, width = 33): WrappedLineRange[] {
  if (text.length === 0) {
    return [{ start: 0, end: 0, text: '' }];
  }

  const lines: WrappedLineRange[] = [];
  let pos = 0;

  while (pos < text.length) {
    if (pos + width >= text.length) {
      lines.push({
        start: pos,
        end: text.length,
        text: text.slice(pos),
      });
      break;
    }

    // Look for the last space within [pos, pos + width - 1] so the break space stays on this line
    let breakAt = -1;
    for (let i = pos + width - 1; i > pos; i--) {
      if (text[i] === ' ') {
        breakAt = i + 1;
        break;
      }
    }

    if (breakAt === -1 || breakAt <= pos) {
      // No space found: hard-break at width
      breakAt = pos + width;
    }

    lines.push({
      start: pos,
      end: breakAt,
      text: text.slice(pos, breakAt),
    });
    pos = breakAt;
  }

  return lines;
}

/**
 * Finds the line index that owns a given caret offset (0..text.length).
 */
export function getLineIndexForCaret(
  lines: WrappedLineRange[],
  caret: number
): number {
  for (let i = 0; i < lines.length; i++) {
    if (caret < lines[i].end) return i;
  }
  return Math.max(0, lines.length - 1);
}

/**
 * Computes SAA5050 sixel masks for a vertical scrollbar of `visibleRows` character cells
 * (3 vertical sub-rows per cell, giving `visibleRows * 3` steps of resolution).
 */
export function computeScrollbarMasks(
  totalLines: number,
  visibleRows: number,
  scrollTop: number
): number[] {
  const totalSubRows = visibleRows * 3;
  if (totalLines <= visibleRows) {
    return Array.from({ length: visibleRows }, () => SIXEL_FULL);
  }

  const maxScroll = Math.max(1, totalLines - visibleRows);
  const clampedScroll = Math.max(0, Math.min(scrollTop, maxScroll));
  const thumbHeight = Math.max(
    1,
    Math.min(totalSubRows - 1, Math.round((visibleRows / totalLines) * totalSubRows))
  );
  const thumbStart = Math.round(
    (clampedScroll / maxScroll) * (totalSubRows - thumbHeight)
  );
  const thumbEnd = thumbStart + thumbHeight;

  const masks: number[] = [];
  for (let row = 0; row < visibleRows; row++) {
    let mask = SIXEL_EMPTY;
    const base = row * 3;
    if (base + 0 >= thumbStart && base + 0 < thumbEnd) mask |= SIXEL_TOP;
    if (base + 1 >= thumbStart && base + 1 < thumbEnd) mask |= SIXEL_MID;
    if (base + 2 >= thumbStart && base + 2 < thumbEnd) mask |= SIXEL_BOT;
    masks.push(mask);
  }
  return masks;
}

function tryPlaceSubpageIndexOnRow(
  row: TeletextRow,
  label: string,
  action: TeletextRun['action']
): TeletextRow | null {
  const needed = label.length + 1; // 1 spacing alpha code + label chars
  const flat: Array<{ ch: string; bg: TeletextColor; fg: TeletextFgColor; hasSixel: boolean }> = [];

  for (const run of row) {
    if (run.sixels) {
      for (let i = 0; i < run.sixels.length; i++) {
        flat.push({ ch: ' ', bg: run.bg, fg: run.fg, hasSixel: true });
      }
    } else {
      for (const ch of run.text) {
        flat.push({ ch, bg: run.bg, fg: run.fg, hasSixel: false });
      }
    }
  }

  let trailingFree = 0;
  for (let i = flat.length - 1; i >= 0; i--) {
    const cell = flat[i];
    if (!cell.hasSixel && cell.ch === ' ' && cell.bg === 'black') {
      trailingFree++;
    } else {
      break;
    }
  }

  if (trailingFree < needed) return null;

  const keepCols = GRID_COLS - needed;
  const kept: TeletextRow = [];
  let col = 0;
  let lastFg: TeletextFgColor = 'white';

  for (const run of row) {
    if (col >= keepCols) break;
    const len = run.sixels ? run.sixels.length : run.text.length;
    if (col + len <= keepCols) {
      kept.push(run);
      col += len;
      lastFg = run.fg;
    } else {
      const take = keepCols - col;
      kept.push({
        ...run,
        text: run.text.slice(0, take),
        sixels: run.sixels ? run.sixels.slice(0, take) : undefined,
      });
      col = keepCols;
      lastFg = run.fg;
    }
  }

  if (col < keepCols) {
    kept.push({
      text: ' '.repeat(keepCols - col),
      fg: lastFg,
      bg: 'black',
    });
  }

  const ariaLabel = `Subpage ${label} - click for next subpage`;
  kept.push({
    text: ' ',
    fg: lastFg,
    bg: 'black',
    code: ALPHA_CODE.yellow,
    action,
    ariaLabel,
  });
  kept.push({
    text: label,
    fg: 'yellow',
    bg: 'black',
    action,
    ariaLabel,
  });

  return kept;
}

/**
 * Places a right-aligned subpage index (e.g. "1/2", "2/3") on the bottom body row
 * above Fastext, or falls back to a row near the top if the bottom right is occupied.
 */
export function withSubpageIndex(
  bodyRows: TeletextRow[],
  subpageIdx: number,
  totalSubpages: number
): TeletextRow[] {
  if (totalSubpages <= 1 || bodyRows.length === 0) return bodyRows;

  const sub = ((subpageIdx % totalSubpages) + totalSubpages) % totalSubpages;
  const label = `${sub + 1}/${totalSubpages}`;
  const action: TeletextRun['action'] = { type: 'subpage', delta: 1 };

  const candidates = [bodyRows.length - 1, 0, 2, 1].filter(
    (idx, pos, arr) => idx >= 0 && idx < bodyRows.length && arr.indexOf(idx) === pos
  );

  for (const rowIdx of candidates) {
    const updated = tryPlaceSubpageIndexOnRow(bodyRows[rowIdx], label, action);
    if (updated) {
      const out = [...bodyRows];
      out[rowIdx] = updated;
      return out;
    }
  }

  return bodyRows;
}


