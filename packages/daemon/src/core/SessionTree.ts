import { EventEmitter } from 'node:events';
import type { SessionNode, SessionStatus } from '@cloudeclaw/shared';

interface Events {
  created: (node: SessionNode) => void;
  updated: (node: SessionNode) => void;
  statusChanged: (e: { sessionId: string; status: SessionStatus }) => void;
  deleted: (e: { sessionId: string }) => void;
}

export class SessionTree {
  private nodes = new Map<string, SessionNode>();
  private childrenIdx = new Map<string | null, Set<string>>();
  private emitter = new EventEmitter();

  on<K extends keyof Events>(event: K, listener: Events[K]): void {
    this.emitter.on(event, listener as (...args: unknown[]) => void);
  }

  add(node: SessionNode): void {
    if (this.nodes.has(node.id)) {
      throw new Error(`session ${node.id} already exists`);
    }
    this.nodes.set(node.id, node);
    this.indexAdd(node);
    this.emitter.emit('created', node);
  }

  update(id: string, patch: Partial<SessionNode>): SessionNode {
    const existing = this.nodes.get(id);
    if (!existing) throw new Error(`session ${id} not found`);
    const next: SessionNode = { ...existing, ...patch };
    this.nodes.set(id, next);
    this.emitter.emit('updated', next);
    if (patch.status && patch.status !== existing.status) {
      this.emitter.emit('statusChanged', { sessionId: id, status: patch.status });
    }
    return next;
  }

  remove(id: string): void {
    const node = this.nodes.get(id);
    if (!node) return;
    this.nodes.delete(id);
    this.indexRemove(node);
    this.emitter.emit('deleted', { sessionId: id });
  }

  get(id: string): SessionNode | undefined {
    return this.nodes.get(id);
  }

  all(): SessionNode[] {
    return [...this.nodes.values()];
  }

  childrenOf(parentId: string): SessionNode[] {
    const ids = this.childrenIdx.get(parentId);
    if (!ids) return [];
    return [...ids].map((id) => this.nodes.get(id)).filter((n): n is SessionNode => Boolean(n));
  }

  descendantsOf(parentId: string): SessionNode[] {
    const out: SessionNode[] = [];
    const stack: string[] = [parentId];
    while (stack.length > 0) {
      const id = stack.pop();
      if (!id) continue;
      for (const child of this.childrenOf(id)) {
        out.push(child);
        stack.push(child.id);
      }
    }
    return out;
  }

  private indexAdd(node: SessionNode): void {
    const set = this.childrenIdx.get(node.parentId) ?? new Set<string>();
    set.add(node.id);
    this.childrenIdx.set(node.parentId, set);
  }

  private indexRemove(node: SessionNode): void {
    this.childrenIdx.get(node.parentId)?.delete(node.id);
  }
}
