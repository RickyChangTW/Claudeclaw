import type { AgentType } from '@cloudeclaw/shared';
import type { AgentAdapter } from './AgentAdapter.js';

export interface AgentRegistry {
  register(adapter: AgentAdapter): void;
  get(type: AgentType): AgentAdapter | undefined;
  list(): AgentAdapter[];
}

export function createRegistry(): AgentRegistry {
  const adapters = new Map<AgentType, AgentAdapter>();
  return {
    register(adapter) {
      adapters.set(adapter.type, adapter);
    },
    get(type) {
      return adapters.get(type);
    },
    list() {
      return [...adapters.values()];
    },
  };
}
