import { describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from './FakeAgentAdapter.js';
import { createRegistry } from './registry.js';

describe('AgentRegistry', () => {
  it('returns the registered adapter for its type', () => {
    const registry = createRegistry();
    const fake = new FakeAgentAdapter();
    registry.register(fake);
    expect(registry.get('claude')).toBe(fake);
  });

  it('returns undefined for unregistered types', () => {
    const registry = createRegistry();
    expect(registry.get('gemini')).toBeUndefined();
  });

  it('list() returns all registered adapters', () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter());
    expect(registry.list().length).toBe(1);
  });
});
