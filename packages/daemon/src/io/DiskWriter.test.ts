import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DiskWriter } from './DiskWriter.js';

describe('DiskWriter', () => {
  let dir: string;
  let writer: DiskWriter;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-disk-'));
    writer = new DiskWriter(dir);
  });
  afterEach(async () => {
    await writer.destroy(); // close open streams before removing dir (Windows file-lock safety)
    rmSync(dir, { recursive: true, force: true });
  });

  it('openSession creates the session directory', async () => {
    await writer.openSession('s1');
    // listing approach:
    const meta = JSON.parse(readFileSync(join(dir, 's1', 'meta.json'), 'utf8'));
    expect(meta.sessionId).toBe('s1');
  });

  it('appendStdout writes one NDJSON line and increments seq', async () => {
    await writer.openSession('s1');
    const seq1 = writer.appendStdout('s1', Buffer.from('hello'));
    const seq2 = writer.appendStdout('s1', Buffer.from('world'));
    await writer.flush('s1');
    const lines = readFileSync(join(dir, 's1', 'stdout.ndjson'), 'utf8')
      .trim()
      .split('\n');
    expect(lines.length).toBe(2);
    expect(seq1).toBe(1);
    expect(seq2).toBe(2);
    const first = JSON.parse(lines[0]!);
    expect(first.seq).toBe(1);
    expect(Buffer.from(first.data, 'base64').toString()).toBe('hello');
  });

  it('closeSession finalises endedAt in meta.json', async () => {
    await writer.openSession('s1');
    await writer.closeSession('s1');
    const meta = JSON.parse(readFileSync(join(dir, 's1', 'meta.json'), 'utf8'));
    expect(typeof meta.endedAt).toBe('number');
  });
});
