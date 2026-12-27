import type { TeletextRow } from '../types/teletext';
import { GRID_COLS } from './gridHelpers';

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const ZXNET_EDITOR_BASE = 'https://zxnet.co.uk/teletext/editor/#0:';
const EDIT_TF_BASE = 'https://edit.tf/#0:';
const TOTAL_ROWS = 25; // Modern edit.tf / ZXNet 25-row frame (1000 chars -> 1167 base64url digits)

/**
 * Encodes an SAA5050 6-bit sixel mask (b0=TL, b1=TR, b2=ML, b3=MR, b4=BL, b5=BR)
 * into an ETS 300 706 G1 block mosaic 7-bit byte (0x20..0x3F, 0x60..0x7F).
 */
function sixelMaskToByte(mask: number): number {
  return 0x20 | (mask & 0x1f) | ((mask & 0x20) << 1);
}

/**
 * Maps a Unicode character to its UK Level 1 Teletext (G0) 7-bit byte.
 */
function charToTeletextByte(ch: string): number {
  if (ch === '£') return 0x23;
  if (ch === '#') return 0x5f;
  const code = ch.charCodeAt(0);
  if (code >= 0x20 && code <= 0x7e) {
    return code;
  }
  return 0x20;
}

/**
 * Converts a 24-row (40x24) Teletext screen into the exact 1000-byte (25x40)
 * 7-bit ETS 300 706 / edit.tf byte stream.
 */
function rowsToTeletextBytes(rows: TeletextRow[]): Uint8Array {
  const bytes = new Uint8Array(TOTAL_ROWS * GRID_COLS);
  bytes.fill(0x20);

  const maxRow = Math.min(rows.length, 24);
  for (let r = 0; r < maxRow; r++) {
    const row = rows[r];
    let col = 0;

    for (const run of row) {
      if (col >= GRID_COLS) break;

      if (run.doubleHeight === 'bottom') {
        // Per ETS 300 706, row n+1 below a double-height row is rendered from row n
        const len = run.sixels ? run.sixels.length : run.text.length;
        for (let i = 0; i < len && col < GRID_COLS; i++) {
          bytes[r * GRID_COLS + col] = 0x20;
          col++;
        }
        continue;
      }

      if (typeof run.code === 'number') {
        const len = run.sixels ? run.sixels.length : run.text.length;
        for (let i = 0; i < len && col < GRID_COLS; i++) {
          bytes[r * GRID_COLS + col] = i === 0 ? run.code & 0x7f : 0x20;
          col++;
        }
        continue;
      }

      if (run.sixels) {
        for (let i = 0; i < run.sixels.length && col < GRID_COLS; i++) {
          bytes[r * GRID_COLS + col] = sixelMaskToByte(run.sixels[i]);
          col++;
        }
        continue;
      }

      for (const ch of run.text) {
        if (col >= GRID_COLS) break;
        bytes[r * GRID_COLS + col] = charToTeletextByte(ch);
        col++;
      }
    }
  }

  return bytes;
}

/**
 * Packs 1000 7-bit Teletext codes MSB-first into a 1167-character RFC 4648 base64url hash
 * compatible with both ZXNet Teletext Editor and Edit.tf.
 */
function encodeTeletextHash(rows: TeletextRow[]): string {
  const bytes = rowsToTeletextBytes(rows);
  let bitBuf = 0;
  let bitCount = 0;
  let encoded = '';

  for (let i = 0; i < bytes.length; i++) {
    bitBuf = (bitBuf << 7) | (bytes[i] & 0x7f);
    bitCount += 7;
    while (bitCount >= 6) {
      bitCount -= 6;
      encoded += BASE64URL[(bitBuf >> bitCount) & 0x3f];
    }
  }

  if (bitCount > 0) {
    encoded += BASE64URL[(bitBuf << (6 - bitCount)) & 0x3f];
  }

  return encoded;
}

export function buildZxnetEditorUrl(rows: TeletextRow[]): string {
  return ZXNET_EDITOR_BASE + encodeTeletextHash(rows);
}

export function buildEditTfUrl(rows: TeletextRow[]): string {
  return EDIT_TF_BASE + encodeTeletextHash(rows);
}

/**
 * Generates a standards-compliant MRG/VBIT2 .tti source file for the current 40x24 screen.
 * Control codes (0x01..0x1F) are encoded using standard ESC (0x1B) + (byte + 0x40) escapes.
 */
export function buildTtiSource(
  rows: TeletextRow[],
  pageNum: string,
  subpageIndex = 0
): string {
  const bytes = rowsToTeletextBytes(rows);
  const cleanPage = pageNum.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
  const sub2 = String(Math.max(0, subpageIndex) % 100).padStart(2, '0');
  const sub4 = String(Math.max(0, subpageIndex) % 10000).padStart(4, '0');

  const lines: string[] = [
    `DE,TEASTOP P${cleanPage}`,
    'DS,inserter',
    `SP,P${cleanPage}.tti`,
    `PN,${cleanPage}${sub2}`,
    `SC,${sub4}`,
    'PS,8000',
    'CT,8,T',
  ];

  for (let r = 0; r < 24; r++) {
    const start = r * GRID_COLS;
    let hasContent = r === 0;
    let rowEncoded = '';
    for (let c = 0; c < GRID_COLS; c++) {
      const b = bytes[start + c] & 0x7f;
      if (b !== 0x20) hasContent = true;
      if (b < 0x20) {
        rowEncoded += `\x1b${String.fromCharCode(b + 0x40)}`;
      } else {
        rowEncoded += String.fromCharCode(b);
      }
    }
    if (hasContent) {
      lines.push(`OL,${r},${rowEncoded}`);
    }
  }

  return lines.join('\n') + '\n';
}

/**
 * Converts raw .tti source into printable lines wrapped strictly to `maxCols` columns
 * for display inside the 40x24 Teletext grid (ESC 0x1B is rendered visibly as '^').
 */
export function wrapTtiLinesForGrid(ttiSource: string, maxCols = 38): string[] {
  const out: string[] = [];
  const rawLines = ttiSource.replace(/\r/g, '').split('\n');
  for (const raw of rawLines) {
    if (raw.length === 0) continue;
    const printable = raw.replace(/\x1b/g, '^');
    for (let i = 0; i < printable.length; i += maxCols) {
      out.push(printable.slice(i, i + maxCols));
    }
  }
  return out;
}
