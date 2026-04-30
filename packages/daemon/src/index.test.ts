import { describe, expect, it } from 'vitest';
import { greet } from './index.js';

describe('daemon entry', () => {
  it('returns the greeting string', () => {
    expect(greet()).toBe('CloudeClaw daemon ready');
  });
});
