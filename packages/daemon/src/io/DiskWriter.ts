import { type WriteStream, createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type SeqCounter, createSeqCounter } from '../utils/sequences.js';

interface SessionState {
  dir: string;
  stdout: WriteStream;
  stderr: WriteStream;
  seq: SeqCounter;
  meta: { sessionId: string; createdAt: number; endedAt?: number };
}

export class DiskWriter {
  private sessions = new Map<string, SessionState>();

  constructor(private readonly rootSessionsDir: string) {}

  async openSession(sessionId: string): Promise<void> {
    const dir = join(this.rootSessionsDir, sessionId);
    await mkdir(dir, { recursive: true });
    const state: SessionState = {
      dir,
      stdout: createWriteStream(join(dir, 'stdout.ndjson'), { flags: 'a' }),
      stderr: createWriteStream(join(dir, 'stderr.ndjson'), { flags: 'a' }),
      seq: createSeqCounter(),
      meta: { sessionId, createdAt: Date.now() },
    };
    this.sessions.set(sessionId, state);
    await this.persistMeta(state);
  }

  appendStdout(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stdout', chunk);
  }

  appendStderr(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stderr', chunk);
  }

  async flush(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    await new Promise<void>((resolve) => {
      s.stdout.write('', () => resolve());
    });
    await new Promise<void>((resolve) => {
      s.stderr.write('', () => resolve());
    });
  }

  async closeSession(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    s.meta.endedAt = Date.now();
    await this.persistMeta(s);
    await Promise.all([
      new Promise<void>((resolve) => s.stdout.end(resolve)),
      new Promise<void>((resolve) => s.stderr.end(resolve)),
    ]);
    this.sessions.delete(sessionId);
  }

  /** Force-destroy all open streams (e.g. for test teardown on Windows). */
  destroy(): void {
    for (const s of this.sessions.values()) {
      s.stdout.destroy();
      s.stderr.destroy();
    }
    this.sessions.clear();
  }

  private appendChannel(sessionId: string, channel: 'stdout' | 'stderr', chunk: Buffer): number {
    const s = this.sessions.get(sessionId);
    if (!s) throw new Error(`session ${sessionId} not open`);
    const seq = s.seq.next();
    const line = JSON.stringify({
      ts: Date.now(),
      seq,
      data: chunk.toString('base64'),
    });
    const stream = channel === 'stdout' ? s.stdout : s.stderr;
    stream.write(`${line}\n`);
    return seq;
  }

  private async persistMeta(s: SessionState): Promise<void> {
    await writeFile(join(s.dir, 'meta.json'), JSON.stringify(s.meta, null, 2));
  }
}
