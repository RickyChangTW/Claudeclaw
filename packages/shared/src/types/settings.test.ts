import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SettingsSchema } from './settings.js';

describe('SettingsSchema', () => {
  it('parses a fully-specified valid object', () => {
    const result = SettingsSchema.parse({
      backlog: { bytesPerSession: 51200 },
      autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
      compression: { enabled: true, gzipAfterMinutes: 60 },
    });
    expect(result.backlog.bytesPerSession).toBe(51200);
  });

  it('rejects negative byte size', () => {
    expect(() =>
      SettingsSchema.parse({
        backlog: { bytesPerSession: -1 },
        autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
        compression: { enabled: true, gzipAfterMinutes: 60 },
      }),
    ).toThrow();
  });

  it('exposes spec defaults via DEFAULT_SETTINGS', () => {
    expect(DEFAULT_SETTINGS.backlog.bytesPerSession).toBe(51200);
    expect(DEFAULT_SETTINGS.autoCleanup.maxAgeDays).toBe(14);
    expect(DEFAULT_SETTINGS.compression.gzipAfterMinutes).toBe(60);
  });
});
