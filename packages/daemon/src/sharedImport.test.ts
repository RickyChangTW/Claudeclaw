import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import type { ServerEvent, SessionNode } from '@cloudeclaw/shared';
import { describe, expect, it } from 'vitest';

describe('@cloudeclaw/shared cross-package import', () => {
  it('exposes DEFAULT_SETTINGS at runtime', () => {
    expect(DEFAULT_SETTINGS.backlog.bytesPerSession).toBe(51200);
  });

  it('lets us declare types from shared (compile-only)', () => {
    const node: SessionNode = {
      id: 'n1',
      parentId: null,
      projectId: 'p1',
      agentType: 'claude',
      cwd: '/tmp',
      status: 'running',
      reportMode: 'auto',
      createdAt: 0,
      title: '',
      spawnSource: 'manual-ui',
    };
    const evt: ServerEvent = { kind: 'session.created', node };
    expect(evt.kind).toBe('session.created');
  });
});
