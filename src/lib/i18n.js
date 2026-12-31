// Runs both at build time and in the browser, so it must not import Node modules.
export const DEFAULT_LOCALE = 'id';
export const LOCALES = ['id', 'en'];

const INTL_LOCALES = { id: 'id-ID', en: 'en-US' };

export const intlLocale = (locale) => INTL_LOCALES[locale] ?? INTL_LOCALES[DEFAULT_LOCALE];

// The pages of this site. JSON, CSV, and zip files are the same in every language, so their paths stay as they are.
// A region has its own page: /daerah/kota-bandung/.
const PAGE_HREF = /^\/(?:[?#].*)?$|^\/(?:daerah(?:\/[a-z-]+)?|download|sources)\/(?:[?#].*)?$/;

export function localizeHref(href, locale) {
  if (locale === DEFAULT_LOCALE || !PAGE_HREF.test(href)) {
    return href;
  }

  return `/${locale}${href}`;
}

// The static paths of a page in every language, for the `[...lang]` route: no prefix for the default language.
export function localePaths(entries = [{}]) {
  return LOCALES.flatMap((locale) =>
    entries.map(({ params, props }) => ({
      params: { lang: locale === DEFAULT_LOCALE ? undefined : locale, ...params },
      props,
    })),
  );
}

export const anchor = (href, text) => `<a href="${href}">${text}</a>`;

// The path of a page without its language prefix: /en/daerah/ and /daerah/ are the same page.
export function unlocalizedPath(pathname) {
  const stripped = pathname.replace(/^\/en(?=\/|$)/, '');

  return stripped === '' ? '/' : stripped;
}
