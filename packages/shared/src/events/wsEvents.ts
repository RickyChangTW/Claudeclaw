import type { Project } from '../types/project.js';
import type { SessionNode, SessionStatus } from '../types/session.js';
import type { Settings } from '../types/settings.js';

// Server → client events
export type ServerEvent =
  | { kind: 'tree.snapshot'; nodes: SessionNode[]; projects: Project[] }
  | { kind: 'session.created'; node: SessionNode }
  | { kind: 'session.statusChanged'; sessionId: string; status: SessionStatus; exitCode?: number }
  | { kind: 'session.deleted'; sessionId: string }
  | { kind: 'project.created'; project: Project }
  | { kind: 'project.updated'; project: Project }
  | { kind: 'project.deleted'; projectId: string }
  | {
      kind: 'stream.data';
      sessionId: string;
      channel: 'stdout' | 'stderr';
      seq: number;
      ts: number;
      data: string; // base64-encoded raw bytes
    }
  | { kind: 'settings.updated'; settings: Settings }
  | { kind: 'toast'; level: 'info' | 'warning' | 'error'; message: string }
  | { kind: 'pong' };

// Client → server messages
export type ClientMessage =
  | { kind: 'subscribe.stream'; sessionId: string; lastSeq?: number }
  | { kind: 'unsubscribe.stream'; sessionId: string }
  | { kind: 'ping' };
