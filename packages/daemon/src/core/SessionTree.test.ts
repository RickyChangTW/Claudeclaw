import type { SessionNode } from '@cloudeclaw/shared';
import { describe, expect, it, vi } from 'vitest';
import { SessionTree } from './SessionTree.js';

function makeNode(id: string, parentId: string | null = null): SessionNode {
  return {
    id,
    parentId,
    projectId: 'p1',
    agentType: 'claude',
    cwd: '/tmp',
    status: 'starting',
    reportMode: 'auto',
    createdAt: 0,
    title: id,
    spawnSource: 'manual-ui',
  };
}

describe('SessionTree', () => {
  it('add stores a node and emits "created"', () => {
    const tree = new SessionTree();
    const handler = vi.fn();
    tree.on('created', handler);
    tree.add(makeNode('a'));
    expect(tree.get('a')?.id).toBe('a');
    expect(handler).toHaveBeenCalledOnce();
  });

  it('update merges fields and emits "statusChanged" when status changes', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    const status = vi.fn();
    tree.on('statusChanged', status);
    tree.update('a', { status: 'running', startedAt: 100 });
    expect(tree.get('a')?.status).toBe('running');
    expect(tree.get('a')?.startedAt).toBe(100);
    expect(status).toHaveBeenCalledWith({ sessionId: 'a', status: 'running' });
  });

  it('childrenOf returns direct children', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    tree.add(makeNode('b', 'a'));
    tree.add(makeNode('c', 'a'));
    expect(
      tree
        .childrenOf('a')
        .map((n) => n.id)
        .sort(),
    ).toEqual(['b', 'c']);
  });

  it('descendantsOf returns all transitive children', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    tree.add(makeNode('b', 'a'));
    tree.add(makeNode('c', 'b'));
    expect(
      tree
        .descendantsOf('a')
        .map((n) => n.id)
        .sort(),
    ).toEqual(['b', 'c']);
  });

  it('remove deletes node and emits "deleted"', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    const handler = vi.fn();
    tree.on('deleted', handler);
    tree.remove('a');
    expect(tree.get('a')).toBeUndefined();
    expect(handler).toHaveBeenCalledWith({ sessionId: 'a' });
  });
});
