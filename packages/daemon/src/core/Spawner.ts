import { existsSync } from 'node:fs';
import type { ServerEvent, SessionNode, SpawnOptions } from '@cloudeclaw/shared';
import { v4 as uuidv4 } from 'uuid';
import type { AgentProcess } from '../agents/AgentAdapter.js';
import type { AgentRegistry } from '../agents/registry.js';
import type { DiskWriter } from '../io/DiskWriter.js';
import { logger } from '../utils/logger.js';
import type { SessionTree } from './SessionTree.js';

export class SpawnError extends Error {
  constructor(
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'SpawnError';
  }
}

export interface SpawnerOpts {
  registry: AgentRegistry;
  tree: SessionTree;
  disk: DiskWriter;
  broadcast: (event: ServerEvent) => void;
}

export class Spawner {
  private procs = new Map<string, AgentProcess>();
  constructor(private readonly opts: SpawnerOpts) {}

  async spawn(opts: SpawnOptions): Promise<string> {
    const adapter = this.opts.registry.get(opts.agentType);
    if (!adapter) {
      throw new SpawnError('agentType not registered', { type: opts.agentType });
    }
    if (!existsSync(opts.cwd)) {
      throw new SpawnError('cwd does not exist', { cwd: opts.cwd });
    }

    const id = uuidv4();
    const node: SessionNode = {
      id,
      parentId: opts.parentSessionId ?? null,
      projectId: opts.projectId,
      agentType: opts.agentType,
      cwd: opts.cwd,
      status: 'starting',
      reportMode: opts.reportMode,
      createdAt: Date.now(),
      title: opts.title ?? `${opts.agentType}-${id.slice(0, 6)}`,
      spawnSource: opts.spawnSource,
    };
    this.opts.tree.add(node);

    let proc: AgentProcess;
    try {
      proc = await adapter.spawn(opts);
    } catch (err) {
      this.opts.tree.update(id, { status: 'crashed', endedAt: Date.now() });
      throw err;
    }
    this.procs.set(id, proc);

    await this.opts.disk.openSession(id);

    const updated = this.opts.tree.update(id, {
      status: 'running',
      pid: proc.pid,
      startedAt: Date.now(),
    });
    this.opts.broadcast({ kind: 'session.created', node: updated });

    proc.stdout.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStdout(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data',
        sessionId: id,
        channel: 'stdout',
        seq,
        ts: Date.now(),
        data: chunk.toString('base64'),
      });
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStderr(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data',
        sessionId: id,
        channel: 'stderr',
        seq,
        ts: Date.now(),
        data: chunk.toString('base64'),
      });
    });

    proc.exitPromise
      .then(async ({ code, signal }) => {
        const status = code === 0 ? 'terminated' : 'crashed';
        this.opts.tree.update(id, {
          status,
          exitCode: code ?? undefined,
          endedAt: Date.now(),
        });
        this.opts.broadcast({
          kind: 'session.statusChanged',
          sessionId: id,
          status,
          exitCode: code ?? undefined,
        });
        await this.opts.disk.closeSession(id);
        this.procs.delete(id);
        logger.info('session ended', { id, code, signal });
      })
      .catch((err) => {
        logger.error('exitPromise rejected', { id, err: String(err) });
        this.opts.tree.update(id, { status: 'crashed', endedAt: Date.now() });
        this.procs.delete(id);
      });

    return id;
  }

  async kill(sessionId: string, mode: 'graceful' | 'force'): Promise<void> {
    const proc = this.procs.get(sessionId);
    const node = this.opts.tree.get(sessionId);
    if (!proc || !node) {
      throw new Error(`session ${sessionId} not found`);
    }
    const adapter = this.opts.registry.get(node.agentType);
    if (!adapter) return;
    await adapter.shutdown(proc, mode);
  }
}
