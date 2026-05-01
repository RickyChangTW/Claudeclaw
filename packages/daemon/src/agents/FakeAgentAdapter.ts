import { PassThrough } from 'node:stream';
import type { SpawnOptions } from '@cloudeclaw/shared';
import type { AgentAdapter, AgentProcess, CloudeClawToolset } from './AgentAdapter.js';

export interface FakeAgentAdapterOptions {
  chunkCount?: number;
  intervalMs?: number;
}

let nextFakePid = -1000;

export class FakeAgentAdapter implements AgentAdapter {
  readonly type = 'claude';
  readonly displayName = 'Fake Agent';
  readonly icon = 'beaker';

  constructor(private opts: FakeAgentAdapterOptions = {}) {}

  async spawn(opts: SpawnOptions): Promise<AgentProcess> {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const stdin = new PassThrough();
    const chunkCount = this.opts.chunkCount ?? 5;
    const intervalMs = this.opts.intervalMs ?? 100;

    let count = 0;
    let resolveExit!: (v: { code: number | null; signal: string | null }) => void;
    const exitPromise = new Promise<{ code: number | null; signal: string | null }>((r) => {
      resolveExit = r;
    });

    const interval = setInterval(() => {
      if (count >= chunkCount) {
        clearInterval(interval);
        stdout.end();
        stderr.end();
        resolveExit({ code: 0, signal: null });
        return;
      }
      stdout.write(`fake line ${count} (cwd=${opts.cwd})\n`);
      count += 1;
    }, intervalMs);

    // Allow shutdown() to interrupt
    (stdout as PassThrough & { _fakeInterval?: NodeJS.Timeout })._fakeInterval = interval;
    (
      stdout as PassThrough & {
        _fakeResolveExit?: (v: { code: number | null; signal: string | null }) => void;
      }
    )._fakeResolveExit = resolveExit;

    return {
      pid: nextFakePid--,
      stdin,
      stdout,
      stderr,
      exitPromise,
    };
  }

  async shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void> {
    const stdout = proc.stdout as PassThrough & {
      _fakeInterval?: NodeJS.Timeout;
      _fakeResolveExit?: (v: { code: number | null; signal: string | null }) => void;
    };
    if (stdout._fakeInterval) clearInterval(stdout._fakeInterval);
    stdout.end();
    (proc.stderr as PassThrough).end();
    stdout._fakeResolveExit?.({
      code: null,
      signal: mode === 'force' ? 'SIGTERM' : 'SIGINT',
    });
  }

  registerTools(_tools: CloudeClawToolset): void {
    // no-op for fake
  }
}
