import { defineConfig } from 'cf/config';

// Static files only, without a Worker script.
export default defineConfig({
  worker: {
    name: 'sekolah',
    compatibilityDate: '2026-12-01',
    domains: ['sekolah.datatins.com'],
    workersDev: false,
    assets: { notFoundHandling: '404-page' },
  },
});
