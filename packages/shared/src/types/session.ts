import type { AgentType, ReportMode, SpawnSource } from './agent.js';

export type SessionStatus =
  | 'starting'
  | 'running'
  | 'idle'
  | 'terminated'
  | 'crashed';

export interface SessionNode {
  id: string;
  parentId: string | null;
  projectId: string;
  agentType: AgentType;
  cwd: string;
  status: SessionStatus;
  exitCode?: number;
  pid?: number;
  reportMode: ReportMode;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  title: string;
  spawnSource: SpawnSource;
  spawnSourceMeta?: Record<string, unknown>;
}
