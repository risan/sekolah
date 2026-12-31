// The base map of the two maps. Loaded after the page, because the library is large.
import { AttributionControl, Map, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);

const BASE_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
export const INK = {
  light: {
    land: '#f3f1ec',
    water: '#d5dfe4',
    line: '#fbfaf7',
    outline: '#a29c91',
    text: '#1b1a17',
    halo: '#fbfaf7',
    select: '#c4501b',
  },
  dark: {
    land: '#1f2023',
    water: '#101418',
    line: '#121315',
    outline: '#605c55',
    text: '#ebe8e1',
    halo: '#121315',
    select: '#f39550',
  },
};
// A base map that does not answer must not keep the map empty.
const BASE_STYLE_TIMEOUT = 4000;
export const collection = (features) => ({ type: 'FeatureCollection', features });

function adapt(layer, theme, locale) {
  if (layer.id === 'background') {
    return { ...layer, paint: { ...layer.paint, 'background-color': INK[theme].land } };
  }

  if (layer['source-layer'] === 'water' && layer.type === 'fill') {
    return { ...layer, paint: { ...layer.paint, 'fill-color': INK[theme].water } };
  }

  if (['water_name', 'place'].includes(layer['source-layer'])) {
    const name = ['coalesce', ['get', `name:${locale}`], ['get', 'name:latin'], ['get', 'name']];

    return { ...layer, layout: { ...layer.layout, 'text-field': name } };
  }

  return layer;
}

// Without the base map, the shapes still work.
async function loadStyle(theme, locale, hidden) {
  // Not AbortSignal.timeout, which iOS 15 does not have.
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), BASE_STYLE_TIMEOUT);

  try {
    const response = await fetch(BASE_STYLES[theme], { signal: request.signal });

    if (!response.ok) {
      throw new Error(`Base map: ${response.status}`);
    }

    const style = await response.json();

    return {
      ...style,
      layers: style.layers
        .filter((layer) => !hidden.includes(layer['source-layer']))
        .map((layer) => adapt(layer, theme, locale)),
    };
  } catch (error) {
    console.warn(error);

    return {
      version: 8,
      sources: {},
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': INK[theme].land } }],
    };
  } finally {
    clearTimeout(timer);
  }
}

/** `hidden` are the layers of the base map to leave out. `draw` puts ours on it, again after each change of theme. */
export async function createBase(container, { theme, labels, hidden, draw, ...options }) {
  const map = new Map({
    container,
    style: await loadStyle(theme, labels.locale, hidden),
    fitBoundsOptions: { padding: 16 },
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: false,
    locale: {
      'NavigationControl.ZoomIn': labels.zoomIn,
      'NavigationControl.ZoomOut': labels.zoomOut,
      'Map.Title': labels.mapLabel,
    },
    ...options,
  });
  let current = theme;

  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
  map.on('style.load', () => draw(map, current));

  return {
    map,
    redraw: () => draw(map, current),
    async setTheme(next) {
      current = next;

      const style = await loadStyle(next, labels.locale, hidden);

      // The reader can change the theme again before the style is there.
      if (current === next) {
        map.setStyle(style, { diff: false });
      }
    },
  };
}
