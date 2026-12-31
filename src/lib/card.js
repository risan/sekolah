// What Wilayah ID shows on its page of a region. All sites that it opens have this form, with ready texts.
import * as m from '../paraglide/messages.js';
import { countOf } from './data.js';
import { formatNumber, formatRatio } from './format.js';
import { LOCALES, localizeHref } from './i18n.js';
import { semesterName } from './semester.js';

const ORIGIN = 'https://sekolah.datatins.com';
const inEach = (textOf) => Object.fromEntries(LOCALES.map((locale) => [locale, textOf(locale)]));

export const cardJson = ({ code, slug }, stats) => ({
  code,
  url: inEach((locale) => ORIGIN + localizeHref(`/daerah/${slug}/`, locale)),
  note: inEach((locale) => semesterName(locale)),
  figures: [
    {
      label: inEach((locale) => m.card_schools({}, { locale })),
      value: inEach((locale) => formatNumber(countOf(code), locale)),
    },
    {
      label: inEach((locale) => m.card_per_class({}, { locale })),
      value: inEach((locale) => formatRatio(stats.SD.perClass, locale)),
    },
  ],
});
