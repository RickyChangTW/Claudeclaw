import { describe, expect, it } from 'vitest';
import { Backlog } from './Backlog.js';

describe('Backlog', () => {
  it('stores entries up to the byte budget then drops oldest', () => {
    const bl = new Backlog(20);
    bl.append({ seq: 1, ts: 0, channel: 'stdout', data: Buffer.from('aaaaaaaaaa') }); // 10 bytes
    bl.append({ seq: 2, ts: 1, channel: 'stdout', data: Buffer.from('bbbbbbbbbb') }); // 10
    bl.append({ seq: 3, ts: 2, channel: 'stdout', data: Buffer.from('cc') }); // 2
    const entries = bl.since(0);
    expect(entries.length).toBe(2); // oldest dropped
    expect(entries[0]?.seq).toBe(2);
  });

  it('since(seq) returns entries strictly after seq', () => {
    const bl = new Backlog(1024);
    bl.append({ seq: 1, ts: 0, channel: 'stdout', data: Buffer.from('a') });
    bl.append({ seq: 2, ts: 0, channel: 'stdout', data: Buffer.from('b') });
    bl.append({ seq: 3, ts: 0, channel: 'stdout', data: Buffer.from('c') });
    expect(bl.since(1).map((e) => e.seq)).toEqual([2, 3]);
    expect(bl.since(3)).toEqual([]);
  });
});
