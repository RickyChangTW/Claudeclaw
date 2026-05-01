import { describe, expect, it } from 'vitest';
import { createSeqCounter } from './sequences.js';

describe('createSeqCounter', () => {
  it('starts at 1 and increments', () => {
    const seq = createSeqCounter();
    expect(seq.next()).toBe(1);
    expect(seq.next()).toBe(2);
  });

  it('peek does not advance', () => {
    const seq = createSeqCounter();
    seq.next();
    expect(seq.peek()).toBe(1);
    expect(seq.next()).toBe(2);
  });
});
