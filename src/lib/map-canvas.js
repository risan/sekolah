// Draws the map of all regencies.
import { collection, createBase, INK } from './map-base.js';
import { UNKNOWN } from './map-colors.js';

const INDONESIA = [95, -11.1, 141.1, 6.1];
// The map has its own borders, and buildings hide the colours.
const HIDDEN_LAYERS = ['place', 'boundary', 'building'];

export async function createMap(container, { theme, labels, onHover, onPick }) {
  // `shapes` are the borders, and `colors` has the colour of each.
  let scene = { shapes: [], colors: {}, selected: '' };
  let hovered = '';

  const outline = (map, id, code) => map.setFilter(id, ['==', ['get', 'code'], code]);

  function addLayers(map, shapes, current) {
    const ink = INK[current];
    // The shapes go under the names of the seas.
    const above = map.getStyle().layers.find(({ type }) => type === 'symbol')?.id;

    map.addSource('shapes', { type: 'geojson', data: shapes, tolerance: 0.2, attribution: labels.attribution });
    map.addLayer(
      {
        id: 'fill',
        type: 'fill',
        source: 'shapes',
        paint: { 'fill-color': ['coalesce', ['get', 'color'], UNKNOWN[current]], 'fill-opacity': 0.8 },
      },
      above,
    );
    map.addLayer(
      {
        id: 'line',
        type: 'line',
        source: 'shapes',
        paint: { 'line-color': ink.line, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 10, 1.5] },
      },
      above,
    );

    for (const [id, color] of [
      ['hovered', ink.outline],
      ['selected', ink.select],
    ]) {
      map.addLayer({
        id,
        type: 'line',
        source: 'shapes',
        filter: ['==', ['get', 'code'], ''],
        paint: { 'line-color': color, 'line-width': 2.5 },
      });
    }
  }

  function draw(map, current) {
    const shapes = collection(
      scene.shapes.map((shape) => ({
        ...shape,
        properties: { ...shape.properties, color: scene.colors[shape.properties.code] },
      })),
    );

    if (map.getSource('shapes')) {
      map.getSource('shapes').setData(shapes);
    } else {
      addLayers(map, shapes, current);
    }

    outline(map, 'selected', scene.selected);
  }

  const { map, redraw, setTheme } = await createBase(container, {
    theme,
    labels,
    hidden: HIDDEN_LAYERS,
    draw,
    bounds: INDONESIA,
    maxBounds: [60, -55, 176, 50],
    maxZoom: 11,
  });

  const codeAt = (point) =>
    (map.getLayer('fill') && map.queryRenderedFeatures(point, { layers: ['fill'] })[0]?.properties.code) || '';

  function hover(code) {
    if (code !== hovered) {
      hovered = code;
      map.getCanvas().style.cursor = code ? 'pointer' : '';

      if (map.getLayer('hovered')) {
        outline(map, 'hovered', code);
      }
    }
  }

  map.on('mousemove', ({ point }) => {
    hover(codeAt(point));
    onHover(hovered, point);
  });
  map.on('mouseout', () => {
    hover('');
    onHover('', null);
  });
  map.on('click', ({ point }) => onPick(codeAt(point)));

  return {
    show(next) {
      scene = next;

      // Before the style is there, `style.load` draws the newest scene.
      if (map.isStyleLoaded() || map.getSource('shapes')) {
        redraw();
      }
    },
    setTheme,
    remove: () => map.remove(),
  };
}
