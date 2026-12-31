// Draws the map of the schools of one regency.
import { collection, createBase, INK } from './map-base.js';

const DOT = { light: '#2e3a8c', dark: '#a3abf0' };
const CLOSE = 14;

const boundsOf = (dots) => [
  [Math.min(...dots.map(({ lng }) => lng)), Math.min(...dots.map(({ lat }) => lat))],
  [Math.max(...dots.map(({ lng }) => lng)), Math.max(...dots.map(({ lat }) => lat))],
];

export async function createMap(container, { theme, labels, onHover, onPick }) {
  // `dots` are { npsn, lat, lng, isExact }.
  let scene = { dots: [], selected: '' };

  const radius = (extra) => ['interpolate', ['linear'], ['zoom'], 9, 2.5 + extra, 12, 4.5 + extra, 15, 8 + extra];

  function addLayers(map, dots, current) {
    const { halo, select } = INK[current];
    const color = DOT[current];
    const isExact = ['get', 'isExact'];

    map.addSource('dots', { type: 'geojson', data: dots, attribution: labels.attribution });
    map.addLayer({
      id: 'dots',
      type: 'circle',
      source: 'dots',
      paint: {
        'circle-radius': radius(0),
        // A hollow dot is only somewhere in the district.
        'circle-color': ['case', isExact, color, halo],
        'circle-stroke-color': ['case', isExact, halo, color],
        'circle-stroke-width': 1.25,
      },
    });
    // A finger needs a bigger target than the dot.
    map.addLayer({
      id: 'targets',
      type: 'circle',
      source: 'dots',
      paint: { 'circle-radius': radius(6), 'circle-opacity': 0 },
    });
    map.addLayer({
      id: 'selected',
      type: 'circle',
      source: 'dots',
      filter: ['==', ['get', 'npsn'], ''],
      paint: {
        'circle-radius': radius(3),
        'circle-color': select,
        'circle-stroke-color': halo,
        'circle-stroke-width': 2,
      },
    });
  }

  function draw(map, current) {
    const dots = collection(
      scene.dots.map(({ lat, lng, ...properties }) => ({
        type: 'Feature',
        properties,
        geometry: { type: 'Point', coordinates: [lng, lat] },
      })),
    );

    if (map.getSource('dots')) {
      map.getSource('dots').setData(dots);
    } else {
      addLayers(map, dots, current);
    }

    map.setFilter('selected', ['==', ['get', 'npsn'], scene.selected]);
  }

  const { map, redraw, setTheme } = await createBase(container, {
    theme,
    labels,
    hidden: [],
    draw,
    bounds: labels.bounds,
    maxZoom: 18,
  });

  // Two dots can be close together, so the nearest one counts.
  function dotAt(point) {
    const found = map.getLayer('targets') ? map.queryRenderedFeatures(point, { layers: ['targets'] }) : [];
    const distance = ({ geometry }) => {
      const { x, y } = map.project(geometry.coordinates);

      return Math.hypot(x - point.x, y - point.y);
    };

    return found.sort((a, b) => distance(a) - distance(b))[0]?.properties.npsn ?? '';
  }

  map.on('mousemove', ({ point }) => {
    const npsn = dotAt(point);

    map.getCanvas().style.cursor = npsn ? 'pointer' : '';
    onHover(npsn, point);
  });
  map.on('mouseout', () => onHover('', null));
  map.on('click', ({ point }) => onPick(dotAt(point)));

  return {
    show(next) {
      const isOther = next.dots !== scene.dots;

      scene = next;

      if (map.isStyleLoaded() || map.getSource('dots')) {
        redraw();
      }

      // Another filter shows all its schools. A chosen school keeps the map where it is.
      if (isOther && next.dots.length && !next.selected) {
        map.fitBounds(boundsOf(next.dots), { padding: 32, maxZoom: CLOSE, duration: 400 });
      }
    },
    flyTo({ lat, lng }) {
      map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), CLOSE), duration: 500 });
    },
    setTheme,
    remove: () => map.remove(),
  };
}
