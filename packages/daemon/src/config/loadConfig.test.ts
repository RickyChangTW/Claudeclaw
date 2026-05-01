import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from './loadConfig.js';

describe('loadConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-test-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    // biome-ignore lint/performance/noDelete: process.env cleanup requires delete to actually unset the variable
    delete process.env.CLOUDECLAW_TOKEN;
    // biome-ignore lint/performance/noDelete: process.env cleanup requires delete to actually unset the variable
    delete process.env.CLOUDECLAW_PORT;
  });

  it('reads token from CLOUDECLAW_TOKEN env', () => {
    process.env.CLOUDECLAW_TOKEN = 'env-secret';
    const cfg = loadConfig({ rootOverride: dir });
    expect(cfg.token).toBe('env-secret');
  });

  it('falls back to auth.json if env var absent', () => {
    writeFileSync(join(dir, 'auth.json'), JSON.stringify({ token: 'file-secret' }));
    const cfg = loadConfig({ rootOverride: dir });
    expect(cfg.token).toBe('file-secret');
  });

  it('throws if no token source is found', () => {
    expect(() => loadConfig({ rootOverride: dir })).toThrowError(/token/);
  });

  it('uses default port 8787 if env unset', () => {
    process.env.CLOUDECLAW_TOKEN = 'x';
    expect(loadConfig({ rootOverride: dir }).port).toBe(8787);
  });
});
