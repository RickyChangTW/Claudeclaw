import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Paths {
  root: string;
  sessions: string;
  settingsFile: string;
  treeFile: string;
  authFile: string;
}

export function resolvePaths(rootOverride?: string): Paths {
  const root = rootOverride ?? join(homedir(), '.cloudeclaw');
  return {
    root,
    sessions: join(root, 'sessions'),
    settingsFile: join(root, 'settings.json'),
    treeFile: join(root, 'tree.json'),
    authFile: join(root, 'auth.json'),
  };
}
