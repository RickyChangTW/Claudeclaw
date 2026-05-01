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
  private allStreams = new Set<WriteStream>();

  constructor(private readonly rootSessionsDir: string) {}

  async openSession(sessionId: string): Promise<void> {
    const dir = join(this.rootSessionsDir, sessionId);
    await mkdir(dir, { recursive: true });
    const stdout = createWriteStream(join(dir, 'stdout.ndjson'), { flags: 'a' });
    const stderr = createWriteStream(join(dir, 'stderr.ndjson'), { flags: 'a' });
    this.allStreams.add(stdout);
    this.allStreams.add(stderr);
    const state: SessionState = {
      dir,
      stdout,
      stderr,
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
    this.sessions.delete(sessionId);
    await Promise.all([
      new Promise<void>((resolve) => {
        s.stdout.once('close', resolve);
        s.stdout.end();
      }),
      new Promise<void>((resolve) => {
        s.stderr.once('close', resolve);
        s.stderr.end();
      }),
    ]);
    this.allStreams.delete(s.stdout);
    this.allStreams.delete(s.stderr);
  }

  /** Force-destroy all streams and wait for them to close (e.g. for test teardown on Windows). */
  async destroy(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const stream of this.allStreams) {
      if (!stream.destroyed) {
        promises.push(
          new Promise<void>((resolve) => {
            stream.once('close', resolve);
            stream.destroy();
          }),
        );
      }
    }
    await Promise.all(promises);
    this.allStreams.clear();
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
