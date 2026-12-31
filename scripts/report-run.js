import { pathToFileURL } from 'node:url';
import { ENDPOINT, KEY } from '../src/lib/errors.js';

// The job runs once a week, and GitHub can start it several hours late. The download of a new month takes some hours more.
const PAUSE_MINUTES = 8 * 24 * 60;

// Tells PagePatrol that the job ended well. When the next report is late, PagePatrol sends an email: a job that fails, or
// that GitHub no longer starts, is then not forgotten.
export async function reportRun(env = process.env) {
  if (env.GITHUB_REPOSITORY !== 'risan/sekolah') {
    console.log('Only a run on GitHub is reported to PagePatrol.');

    return;
  }

  // Not `checkIn` of the client: that one never says when PagePatrol did not take the report.
  const response = await fetch(`${ENDPOINT}?key=${KEY}`, {
    method: 'POST',
    body: JSON.stringify({ environment: 'production', job: { name: 'school data', every: PAUSE_MINUTES } }),
    signal: AbortSignal.timeout(30_000),
  });
  const { accepted } = response.ok ? await response.json() : {};

  if (accepted !== 1) {
    throw new Error(`PagePatrol did not take the report (${response.status})`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await reportRun();
}
