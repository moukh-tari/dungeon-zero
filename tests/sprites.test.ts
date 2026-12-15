import { describe, expect, it } from 'vitest';
import { SPRITES } from '../src/art/sprites';
import { PALETTE } from '../src/art/palette';

describe('sprite data', () => {
  for (const [name, frames] of Object.entries(SPRITES)) {
    it(`${name}: frames share one size and use only palette colours`, () => {
      const h = frames[0].length;
      const w = frames[0][0].length;
      for (const frame of frames) {
        expect(frame.length).toBe(h);
        for (const row of frame) {
          expect(row.length, `row "${row}"`).toBe(w);
          for (const ch of row) if (ch !== '.') expect(PALETTE[ch], `unknown colour "${ch}"`).toBeDefined();
        }
      }
    });
  }
});
