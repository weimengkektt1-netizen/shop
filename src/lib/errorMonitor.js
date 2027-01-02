import { getNativeAppVersion, getNativePlatform, reportNativeJsError } from './nativeApp.js';

const STORAGE_KEY = 'myyoupin_error_log_v1';
const MAX_STORED_ERRORS = 20;

export function parseSentryDsn(dsn) {
  if (!dsn || typeof dsn !== 'string') return null;
  try {
    const parsed = new URL(dsn.trim());
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId) return null;
    return {
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(publicKey)}&sentry_version=7`,
      dsn: dsn.trim(),
    };
  } catch {
    return null;
  }
}

export function buildErrorTelemetryRecord(error, context = {}) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String(error?.message || error || 'Unknown error');
  const stack = error instanceof Error && error.stack ? String(error.stack).slice(0, 1200) : '';
  return {
    timestamp: new Date().toISOString(),
    message: message.slice(0, 400),
    stack,
    route: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '',
    platform: getNativePlatform(),
    appVersion: getNativeAppVersion() || 'web',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    context,
  };
}

export function captureAppError(error, context = {}) {
  const record = buildErrorTelemetryRecord(error, context);

  // 1. Forward to Android logcat bridge when inside native Android app
  reportNativeJsError(record);

  // 2. Keep rolling diagnostic buffer locally for troubleshooting
  try {
    if (typeof localStorage !== 'undefined') {
      const prev = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      const next = [record, ...(Array.isArray(prev) ? prev : [])].slice(0, MAX_STORED_ERRORS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }

  // 3. Optional zero-SDK Sentry envelope reporting when VITE_SENTRY_DSN is configured
  const sentryDsn =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SENTRY_DSN) || '';
  const sentryTarget = parseSentryDsn(sentryDsn);
  if (sentryTarget && typeof fetch === 'function') {
    const eventId = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
    const header = JSON.stringify({ event_id: eventId, dsn: sentryTarget.dsn, sent_at: record.timestamp });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: eventId,
      timestamp: record.timestamp,
      level: 'error',
      platform: 'javascript',
      release: `myyoupin@${record.appVersion}`,
      tags: { runtime_platform: record.platform },
      request: { url: record.route },
      message: record.message,
      extra: { stack: record.stack, ...record.context },
    });
    fetch(sentryTarget.envelopeUrl, {
      method: 'POST',
      body: `${header}\n${itemHeader}\n${payload}`,
      keepalive: true,
    }).catch(() => {
      // non-blocking telemetry
    });
  }

  return record;
}

let globalMonitorInstalled = false;

export function installGlobalErrorMonitor() {
  if (globalMonitorInstalled || typeof window === 'undefined') return;
  globalMonitorInstalled = true;

  window.addEventListener('error', (event) => {
    captureAppError(event.error || event.message || 'Window error', {
      source: 'window.error',
      filename: event.filename || '',
      lineno: event.lineno || 0,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    captureAppError(event.reason || 'Unhandled promise rejection', {
      source: 'unhandledrejection',
    });
  });
}
