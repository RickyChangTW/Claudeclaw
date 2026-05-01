import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from './logger.js';

describe('logger', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    logSpy.mockRestore();
  });

  it('emits an INFO line containing the message', () => {
    logger.info('hello world');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0]?.[0]).toContain('INFO');
    expect(logSpy.mock.calls[0]?.[0]).toContain('hello world');
  });

  it('serialises meta as JSON', () => {
    logger.info('with meta', { foo: 1 });
    expect(logSpy.mock.calls[0]?.[0]).toContain('"foo":1');
  });
});
