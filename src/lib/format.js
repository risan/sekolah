import { intlLocale } from './i18n.js';

export const formatNumber = (value, locale) => new Intl.NumberFormat(intlLocale(locale)).format(value);

// One digit after the comma, also for 20.0: the numbers of a list stay in line.
export const formatRatio = (value, locale) =>
  value === null
    ? '–'
    : new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

export const formatMeasure = (value, isShare, locale) =>
  value !== null && isShare ? `${formatRatio(value, locale)}%` : formatRatio(value, locale);

// From a day such as 2025-12-16.
export const formatDate = (day, locale) =>
  new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day));

export const formatBytes = (bytes, locale) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KiB` : `${formatRatio(bytes / (1024 * 1024), locale)} MiB`;
