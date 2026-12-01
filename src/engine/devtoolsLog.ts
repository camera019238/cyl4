export type DevLogLevel = 'log' | 'info' | 'warn' | 'error' | 'net';

export interface DevLogEntry {
  id: number;
  timestamp: number;
  level: DevLogLevel;
  source: string;
  message: string;
}

const MAX_LOGS = 250;
let seq = 1;
let installed = false;
let entries: DevLogEntry[] = [];
const listeners = new Set<(logs: DevLogEntry[]) => void>();

function formatArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function emit(): void {
  const snapshot = [...entries];
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function pushDevLog(
  level: DevLogLevel,
  source: string,
  message: string,
): void {
  const item: DevLogEntry = {
    id: seq++,
    timestamp: Date.now(),
    level,
    source,
    message,
  };
  entries = [...entries.slice(-(MAX_LOGS - 1)), item];
  emit();
}

export function clearDevLogs(): void {
  entries = [];
  emit();
}

export function getDevLogs(): DevLogEntry[] {
  return [...entries];
}

export function subscribeDevLogs(
  listener: (logs: DevLogEntry[]) => void,
): () => void {
  listeners.add(listener);
  listener([...entries]);
  return () => {
    listeners.delete(listener);
  };
}

export function installDevToolsLogCapture(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  try {
    const origLog = console.log.bind(console);
    const origInfo = console.info.bind(console);
    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);

    console.log = (...args: unknown[]) => {
      origLog(...args);
      pushDevLog('log', 'console', args.map(formatArg).join(' '));
    };
    console.info = (...args: unknown[]) => {
      origInfo(...args);
      pushDevLog('info', 'console', args.map(formatArg).join(' '));
    };
    console.warn = (...args: unknown[]) => {
      origWarn(...args);
      pushDevLog('warn', 'console', args.map(formatArg).join(' '));
    };
    console.error = (...args: unknown[]) => {
      origError(...args);
      pushDevLog('error', 'console', args.map(formatArg).join(' '));
    };
  } catch {
    // Ignore restricted console environments
  }

  try {
    window.addEventListener('error', (ev) => {
      pushDevLog(
        'error',
        'window.onerror',
        `${ev.message} (${ev.filename}:${ev.lineno})`,
      );
    });

    window.addEventListener('unhandledrejection', (ev) => {
      pushDevLog(
        'error',
        'promise',
        `UnhandledRejection: ${formatArg(ev.reason)}`,
      );
    });
  } catch {
    // Ignore event listener restrictions
  }

  try {
    if (typeof window.fetch === 'function') {
      const origFetch = window.fetch.bind(window);
      const patchedFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const method = init?.method ?? 'GET';
        const t0 = performance.now();
        try {
          const resp = await origFetch(input, init);
          const ms = Math.round(performance.now() - t0);
          if (url.includes('/api/') || !resp.ok) {
            pushDevLog('net', 'fetch', `${method} ${url} → ${resp.status} (${ms}ms)`);
          }
          return resp;
        } catch (err) {
          const ms = Math.round(performance.now() - t0);
          pushDevLog('error', 'fetch', `${method} ${url} FAILED (${ms}ms): ${formatArg(err)}`);
          throw err;
        }
      };

      try {
        window.fetch = patchedFetch;
      } catch {
        try {
          Object.defineProperty(window, 'fetch', {
            value: patchedFetch,
            writable: true,
            configurable: true,
          });
        } catch {
          // Window.fetch has only a getter or is non-configurable in this sandbox; keep native fetch
        }
      }
    }
  } catch {
    // Ignore fetch interception failure in restricted sandbox
  }

  pushDevLog(
    'info',
    'devtools',
    'Consola DevTools inicializada. Pulsa Ctrl+Shift+D (^+↑+D) en cualquier momento.',
  );
}
