import type { Readable, Writable } from 'node:stream';
import type { AgentType, CompletionSignal, SpawnOptions } from '@cloudeclaw/shared';

export interface AgentProcess {
  pid: number;
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  exitPromise: Promise<{ code: number | null; signal: string | null }>;
}

export type AgentStream = Readable;

// Phase 0 Toolset is opaque; Phase 1+ defines real tool surface.
export interface CloudeClawToolset {
  spawnSession?: unknown;
}

export interface AgentAdapter {
  readonly type: AgentType;
  readonly displayName: string;
  readonly icon: string;

  spawn(opts: SpawnOptions): Promise<AgentProcess>;
  shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void>;

  /** Phase 0: optional, may be a no-op. Group 3b's ClaudeAdapter implements meaningfully. */
  registerTools?(tools: CloudeClawToolset): void;

  /** Phase 0: optional. Default implementations rely on `exitPromise` for completion detection. */
  detectCompletion?(stream: AgentStream): CompletionSignal | null;
}
