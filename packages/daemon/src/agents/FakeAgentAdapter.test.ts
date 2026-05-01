import { describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from './FakeAgentAdapter.js';

describe('FakeAgentAdapter', () => {
  it('declares itself as agent type "claude" for use as a stand-in', () => {
    const adapter = new FakeAgentAdapter();
    expect(adapter.type).toBe('claude');
  });

  it('spawn() emits scripted stdout chunks then exits cleanly', async () => {
    const adapter = new FakeAgentAdapter({ chunkCount: 3, intervalMs: 5 });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: '/tmp',
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    const chunks: string[] = [];
    proc.stdout.on('data', (b: Buffer) => chunks.push(b.toString('utf8')));
    const result = await proc.exitPromise;
    expect(result.code).toBe(0);
    expect(chunks.length).toBe(3);
    expect(chunks[0]).toContain('fake');
  });

  it('shutdown(force) ends streams immediately', async () => {
    const adapter = new FakeAgentAdapter({ chunkCount: 100, intervalMs: 1000 });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: '/tmp',
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await adapter.shutdown(proc, 'force');
    const result = await proc.exitPromise;
    expect(result.signal).toBe('SIGTERM');
  });
});
