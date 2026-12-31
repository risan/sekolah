import { pathToFileURL } from 'node:url';
import { ENDPOINT, KEY } from '../src/lib/errors.js';
import { Client } from '../src/vendor/pagepatrol/index.js';

// The job runs once a week, and GitHub can start it several hours late. The download of a new month takes some hours more.
const PAUSE_MINUTES = 8 * 24 * 60;

// Tells PagePatrol that the job ended well. When the next report is late, PagePatrol sends an email: a job that fails, or
// that GitHub no longer starts, is then not forgotten.
export async function reportRun(env = process.env) {
  if (env.GITHUB_REPOSITORY !== 'risan/sekolah' || env.GITHUB_EVENT_NAME !== 'schedule') {
    console.log('Only a scheduled run on GitHub is reported to PagePatrol.');

    return;
  }

  const client = new Client({
    endpoint: ENDPOINT,
    key: KEY,
    environment: 'production',
    captureUnhandled: false,
    breadcrumbs: false,
    captureDisplay: false,
  });

  await client.checkIn('school data', PAUSE_MINUTES);
  client.close();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await reportRun();
}
