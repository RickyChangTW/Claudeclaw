import { z } from 'zod';

export const SettingsSchema = z.object({
  backlog: z.object({
    bytesPerSession: z.number().int().min(1024),
  }),
  autoCleanup: z.object({
    enabled: z.boolean(),
    maxAgeDays: z.number().int().min(1),
    maxTotalSizeMb: z.number().int().min(1),
    streamLogMaxMb: z.number().int().min(1),
  }),
  compression: z.object({
    enabled: z.boolean(),
    gzipAfterMinutes: z.number().int().min(1),
  }),
});

export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({
  backlog: { bytesPerSession: 51200 },
  autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
  compression: { enabled: true, gzipAfterMinutes: 60 },
});
