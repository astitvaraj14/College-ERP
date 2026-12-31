import { useEffect, useRef } from 'react';

const CHANNEL_NAME = 'dbit_erp_sync';
const STORAGE_KEY = 'dbit_erp_sync_tick';

/**
 * Broadcast a real-time sync signal to current tab and all open browser tabs.
 */
export function emitSyncEvent(scope = 'all') {
  const payload = { scope, ts: Date.now() };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel unsupported
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent(CHANNEL_NAME, { detail: payload }));
  } catch {
    // ignore storage errors
  }
}

/**
 * Real-time sync hook:
 * - Fires instantly when another tab or action mutates data
 * - Polls silently on an interval while the tab is visible
 * - Refreshes immediately on window focus / visibilitychange / online
 */
export function useRealtimeSync(callback, deps = [], { intervalMs = 4000, enabled = true } = {}) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!enabled) return undefined;

    const trigger = () => {
      if (document.visibilityState === 'visible') {
        cbRef.current(true);
      }
    };

    let ch = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(CHANNEL_NAME);
        ch.onmessage = trigger;
      }
    } catch {
      ch = null;
    }

    const onStorage = (e) => {
      if (e.key === STORAGE_KEY) trigger();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') cbRef.current(true);
    };

    window.addEventListener(CHANNEL_NAME, trigger);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', trigger);
    window.addEventListener('online', trigger);
    document.addEventListener('visibilitychange', onVisibility);

    const timer = setInterval(trigger, intervalMs);

    return () => {
      clearInterval(timer);
      if (ch) ch.close();
      window.removeEventListener(CHANNEL_NAME, trigger);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', trigger);
      window.removeEventListener('online', trigger);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, ...deps]);
}
