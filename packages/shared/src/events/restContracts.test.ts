import { describe, expect, it } from 'vitest';
import {
  CreateProjectRequestSchema,
  CreateSessionRequestSchema,
} from './restContracts.js';

describe('CreateSessionRequestSchema', () => {
  it('accepts a minimal valid request', () => {
    const parsed = CreateSessionRequestSchema.parse({
      agentType: 'claude',
      projectId: 'p1',
      cwd: '/tmp/work',
      reportMode: 'auto',
    });
    expect(parsed.agentType).toBe('claude');
  });

  it('rejects unknown agentType', () => {
    expect(() =>
      CreateSessionRequestSchema.parse({
        agentType: 'mystery',
        projectId: 'p1',
        cwd: '/tmp',
        reportMode: 'auto',
      }),
    ).toThrow();
  });

  it('rejects empty cwd', () => {
    expect(() =>
      CreateSessionRequestSchema.parse({
        agentType: 'claude',
        projectId: 'p1',
        cwd: '',
        reportMode: 'auto',
      }),
    ).toThrow();
  });
});

describe('CreateProjectRequestSchema', () => {
  it('requires non-empty name and rootPath', () => {
    expect(() => CreateProjectRequestSchema.parse({ name: '', rootPath: '/x' })).toThrow();
    expect(() => CreateProjectRequestSchema.parse({ name: 'x', rootPath: '' })).toThrow();
    expect(CreateProjectRequestSchema.parse({ name: 'x', rootPath: '/x' }).name).toBe('x');
  });
});
