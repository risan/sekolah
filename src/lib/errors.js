import { captureException, init } from '../vendor/pagepatrol/index.js';

export const ORIGIN = 'https://sekolah.datatins.com';
export const ENDPOINT = 'https://patrol.risanb.com/api/ingest';
// Public: it can only send errors.
export const KEY = '05517dd14067d68092e428d630521494';

// Errors go to PagePatrol, the site owner's own error tracker, and only from the live site.
export function startErrorReports({
  origin = globalThis.location?.origin,
  release = globalThis.document?.documentElement.dataset.release,
} = {}) {
  if (origin !== ORIGIN) {
    return null;
  }

  // Astro only prints the error of a component that cannot start.
  globalThis.addEventListener?.('astro:hydration-error', ({ detail }) => captureException(detail.error));

  return init({
    endpoint: ENDPOINT,
    key: KEY,
    release,
    environment: 'production',
    redact: true,
  });
}

// On import, so that it runs as early as a module can.
startErrorReports();
