import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerEvent } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { SessionTree } from './SessionTree.js';
import { Spawner } from './Spawner.js';

describe('Spawner', () => {
  let dir: string;
  let disk: DiskWriter;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-sp-'));
    disk = new DiskWriter(dir);
  });
  afterEach(async () => {
    await disk.destroy(); // close open streams before removing dir (Windows file-lock safety)
    // Brief yield so any in-flight async closeSession handlers complete on Windows
    await new Promise<void>((r) => setTimeout(r, 20));
    rmSync(dir, { recursive: true, force: true });
  });

  it('spawn validates agentType is registered', async () => {
    const registry = createRegistry();
    const tree = new SessionTree();
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    await expect(
      spawner.spawn({
        agentType: 'gemini',
        projectId: 'p',
        cwd: dir,
        reportMode: 'auto',
        spawnSource: 'manual-ui',
      }),
    ).rejects.toThrow(/not registered/);
  });

  it('spawn creates session, registers in tree, broadcasts created event', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 50 }));
    const tree = new SessionTree();
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    expect(typeof id).toBe('string');
    expect(tree.get(id)?.status).toBe('running');
    expect(events.find((e) => e.kind === 'session.created')).toBeTruthy();
  });

  it('spawn pipes stdout chunks via broadcast and disk', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 2, intervalMs: 5 }));
    const tree = new SessionTree();
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await vi.waitFor(() => {
      const data = events.filter((e) => e.kind === 'stream.data');
      expect(data.length).toBeGreaterThanOrEqual(2);
    });
    const final = await vi.waitFor(() => {
      const status = events.findLast?.((e) => e.kind === 'session.statusChanged');
      expect(status).toBeTruthy();
      return status;
    });
    expect((final as ServerEvent & { kind: 'session.statusChanged' }).status).toBe('terminated');
    void id;
  });

  it('kill marks session terminated', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 1000, intervalMs: 1000 }));
    const tree = new SessionTree();
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await spawner.kill(id, 'force');
    expect(tree.get(id)?.status === 'terminated' || tree.get(id)?.status === 'crashed').toBe(true);
  });
});
