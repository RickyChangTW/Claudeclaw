type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL: LogLevel = (process.env.CLOUDECLAW_LOG_LEVEL as LogLevel) ?? 'info';
const LEVEL_ORDER: LogLevel[] = ['debug', 'info', 'warn', 'error'];

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER.indexOf(level) >= LEVEL_ORDER.indexOf(LEVEL);
}

function format(level: LogLevel, msg: string, meta?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
  return `[${ts}] ${level.toUpperCase()} ${msg}${metaStr}`;
}

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('debug') && console.log(format('debug', msg, meta)),
  info: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('info') && console.log(format('info', msg, meta)),
  warn: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('warn') && console.warn(format('warn', msg, meta)),
  error: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('error') && console.error(format('error', msg, meta)),
};
