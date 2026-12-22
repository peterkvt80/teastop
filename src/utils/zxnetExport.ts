import type { TeletextRow } from '../types/teletext';
import { GRID_COLS } from './gridHelpers';

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const ZXNET_EDITOR_BASE = 'https://zxnet.co.uk/teletext/editor/#0:';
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
 * compatible with the ZXNet Teletext Editor (https://zxnet.co.uk/teletext/editor/).
 */
export function buildZxnetEditorUrl(rows: TeletextRow[]): string {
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

  return ZXNET_EDITOR_BASE + encoded;
}
