import { describe, expect, it } from 'vitest';
import { verifyAuthHeader, verifyTokenQuery } from './TokenAuth.js';

describe('verifyAuthHeader', () => {
  it('accepts a correct Bearer token', () => {
    expect(verifyAuthHeader('Bearer secret', 'secret')).toBe(true);
  });
  it('rejects mismatched token', () => {
    expect(verifyAuthHeader('Bearer wrong', 'secret')).toBe(false);
  });
  it('rejects missing header', () => {
    expect(verifyAuthHeader(undefined, 'secret')).toBe(false);
  });
  it('rejects malformed header', () => {
    expect(verifyAuthHeader('secret', 'secret')).toBe(false);
  });
});

describe('verifyTokenQuery', () => {
  it('accepts ?token=secret', () => {
    expect(verifyTokenQuery('secret', 'secret')).toBe(true);
  });
  it('rejects mismatch', () => {
    expect(verifyTokenQuery('wrong', 'secret')).toBe(false);
  });
  it('rejects undefined', () => {
    expect(verifyTokenQuery(undefined, 'secret')).toBe(false);
  });
});
