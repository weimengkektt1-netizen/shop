import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const SCROLL_STORAGE_KEY = 'myyoupin_scroll_positions_v1';
const MAX_STORED_ENTRIES = 60;

function readSavedPositions() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage?.getItem(SCROLL_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedPositions(map) {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > MAX_STORED_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_ENTRIES))
        : map;
    window.sessionStorage?.setItem(SCROLL_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Pure helper to determine target scroll Y for a route transition.
 */
export function resolveScrollTargetY({ navigationType, locationKey, routePath, savedPositions }) {
  if (navigationType !== 'POP') return 0;
  const byKey = savedPositions?.[locationKey];
  if (typeof byKey === 'number' && Number.isFinite(byKey) && byKey >= 0) {
    return byKey;
  }
  const byPath = savedPositions?.[routePath];
  if (typeof byPath === 'number' && Number.isFinite(byPath) && byPath >= 0) {
    return byPath;
  }
  return 0;
}

/**
 * App-like scroll management for SPA navigation:
 * - PUSH / REPLACE navigates cleanly to top immediately (no slow smooth-scroll lag).
 * - POP (Android Back / browser Back) restores the exact previous scroll Y position,
 *   including retrying briefly while lazy routes or cached grids finish layout.
 */
export default function ScrollRestorationManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positionsRef = useRef(null);
  if (positionsRef.current === null) {
    positionsRef.current = readSavedPositions();
  }

  const activeRouteRef = useRef({
    key: location.key,
    path: `${location.pathname}${location.search}`,
  });

  // Disable browser's native scroll restoration so SPA transitions stay deterministic
  useEffect(() => {
    if (typeof window === 'undefined' || !('scrollRestoration' in window.history)) {
      return undefined;
    }
    const prev = window.history.scrollRestoration;
    try {
      window.history.scrollRestoration = 'manual';
    } catch {
      // ignore
    }
    return () => {
      try {
        window.history.scrollRestoration = prev;
      } catch {
        // ignore
      }
    };
  }, []);

  // Track scroll position of the active route using passive scroll listener
  useEffect(() => {
    const routeKey = location.key;
    const routePath = `${location.pathname}${location.search}`;
    activeRouteRef.current = { key: routeKey, path: routePath };

    let readyToRecord = false;
    // Brief grace window prevents browser clamp/restore scroll events right after navigation
    // from overwriting the route's saved position before restoration finishes.
    const readyTimer = window.setTimeout(() => {
      readyToRecord = true;
    }, 120);

    const handleScroll = () => {
      if (!readyToRecord) return;
      const y = Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0));
      positionsRef.current[routeKey] = y;
      positionsRef.current[routePath] = y;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.clearTimeout(readyTimer);
      window.removeEventListener('scroll', handleScroll);
      writeSavedPositions(positionsRef.current);
    };
  }, [location.key, location.pathname, location.search]);

  // Apply scroll target on route transitions
  useEffect(() => {
    if (location.hash) {
      const targetId = location.hash.slice(1);
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto' });
        return undefined;
      }
    }

    const routePath = `${location.pathname}${location.search}`;
    const targetY = resolveScrollTargetY({
      navigationType,
      locationKey: location.key,
      routePath,
      savedPositions: positionsRef.current,
    });

    const scrollNow = () => {
      try {
        window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, targetY);
      }
    };

    scrollNow();

    if (navigationType !== 'POP' || targetY <= 0) {
      return undefined;
    }

    // Retry briefly for lazy-loaded pages whose height expands after Suspense resolves
    let cancelled = false;
    const cancelRestore = () => {
      cancelled = true;
    };
    window.addEventListener('touchstart', cancelRestore, { passive: true, once: true });
    window.addEventListener('wheel', cancelRestore, { passive: true, once: true });

    const rafId = window.requestAnimationFrame(() => {
      if (!cancelled) scrollNow();
    });
    const timer1 = window.setTimeout(() => {
      if (!cancelled) scrollNow();
    }, 90);
    const timer2 = window.setTimeout(() => {
      if (!cancelled) scrollNow();
    }, 240);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.removeEventListener('touchstart', cancelRestore);
      window.removeEventListener('wheel', cancelRestore);
    };
  }, [location.key, location.pathname, location.search, location.hash, navigationType]);

  return null;
}
