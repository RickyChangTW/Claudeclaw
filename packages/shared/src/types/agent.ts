export type AgentType = 'claude' | 'gemini';

export type ReportMode = 'auto' | 'manual';

export type SpawnSource = 'manual-ui' | 'mcp-tool' | 'inbound-api';

export interface SpawnOptions {
  agentType: AgentType;
  projectId: string;
  cwd: string;
  initialPrompt?: string;
  env?: Record<string, string>;
  parentSessionId?: string | null;
  reportMode: ReportMode;
  spawnSource: SpawnSource;
  title?: string;
}

export type CompletionSignal =
  | { kind: 'natural'; exitCode: number }
  | { kind: 'forced' }
  | { kind: 'crashed'; exitCode?: number; signal?: string };
