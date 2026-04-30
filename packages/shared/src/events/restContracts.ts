import { z } from 'zod';
import type { Project } from '../types/project.js';
import type { SessionStatus } from '../types/session.js';
import type { Settings } from '../types/settings.js';
// NOTE: `SettingsSchema` import dropped after the deepPartial() amendment —
// the nested .partial() form re-spells the schema inline, so the value
// import would be orphaned and Biome would flag it.

// POST /api/sessions
export const CreateSessionRequestSchema = z.object({
  agentType: z.enum(['claude', 'gemini']),
  projectId: z.string().min(1),
  cwd: z.string().min(1),
  initialPrompt: z.string().optional(),
  parentSessionId: z.string().nullable().optional(),
  reportMode: z.enum(['auto', 'manual']),
  title: z.string().optional(),
  env: z.record(z.string(), z.string()).optional(),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;
export interface CreateSessionResponse {
  sessionId: string;
}

// DELETE /api/sessions/:id  → 204 No Content (no body)

// GET /api/settings
export type GetSettingsResponse = Settings;

// PATCH /api/settings  (partial update)
// NOTE: written for zod v4 (resolved by Task 2.1). v4 removed `.deepPartial()`,
// so we expand each nested object explicitly with `.partial()` then wrap the
// outer object with `.partial()` too. Verified: parses `{}` and arbitrary
// partial subtrees successfully.
export const PatchSettingsRequestSchema = z
  .object({
    backlog: z.object({ bytesPerSession: z.number().int().min(1024) }).partial(),
    autoCleanup: z
      .object({
        enabled: z.boolean(),
        maxAgeDays: z.number().int().min(1),
        maxTotalSizeMb: z.number().int().min(1),
        streamLogMaxMb: z.number().int().min(1),
      })
      .partial(),
    compression: z
      .object({
        enabled: z.boolean(),
        gzipAfterMinutes: z.number().int().min(1),
      })
      .partial(),
  })
  .partial();
export type PatchSettingsRequest = z.infer<typeof PatchSettingsRequestSchema>;

// GET /api/storage/sessions
export interface StorageSessionEntry {
  sessionId: string;
  projectId: string;
  bytes: number;
  createdAt: number;
  endedAt?: number;
  status: SessionStatus;
}
export interface ListStorageSessionsResponse {
  entries: StorageSessionEntry[];
}

// POST /api/projects
export const CreateProjectRequestSchema = z.object({
  name: z.string().min(1),
  rootPath: z.string().min(1),
});
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;
export type CreateProjectResponse = Project;

// PATCH /api/projects/:id
export const PatchProjectRequestSchema = z.object({
  name: z.string().min(1).optional(),
  collapsed: z.boolean().optional(),
});
export type PatchProjectRequest = z.infer<typeof PatchProjectRequestSchema>;

// GET /api/health
export interface HealthResponse {
  status: 'ok';
  uptimeMs: number;
}
