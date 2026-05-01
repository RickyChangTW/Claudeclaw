import { readFileSync } from 'node:fs';
import { type Paths, resolvePaths } from './paths.js';

export interface DaemonConfig {
  token: string;
  port: number;
  host: string;
  paths: Paths;
}

export function loadConfig(opts?: { rootOverride?: string }): DaemonConfig {
  const paths = resolvePaths(opts?.rootOverride);
  const token = readToken(paths);
  if (!token) {
    throw new Error(
      'No token configured: set CLOUDECLAW_TOKEN env var or write { "token": "..." } to ' +
        paths.authFile,
    );
  }
  const port = Number(process.env.CLOUDECLAW_PORT ?? 8787);
  const host = process.env.CLOUDECLAW_HOST ?? '127.0.0.1';
  return { token, port, host, paths };
}

function readToken(paths: Paths): string | null {
  const env = process.env.CLOUDECLAW_TOKEN;
  if (env && env.length > 0) return env;
  try {
    const raw = readFileSync(paths.authFile, 'utf8');
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed.token === 'string' && parsed.token.length > 0 ? parsed.token : null;
  } catch {
    return null;
  }
}
