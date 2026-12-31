// The map of a page: it follows the theme, and says when the browser cannot draw it.
import { onMounted, onUnmounted, ref, watch } from 'vue';

export function useMap({ canvas, scene, labels, load, onHover, onPick }) {
  const theme = ref('light');
  const noMap = ref(false);
  let map = null;
  // Where to go when the map is there.
  let target = null;
  let darkMode = null;

  const currentTheme = () => document.documentElement.dataset.theme ?? (darkMode.matches ? 'dark' : 'light');

  function syncTheme() {
    if (theme.value !== currentTheme()) {
      theme.value = currentTheme();
      map?.setTheme(theme.value);
    }
  }

  const show = () => map?.show(scene.value);

  onMounted(async () => {
    watch(scene, show);
    darkMode = matchMedia('(prefers-color-scheme: dark)');
    theme.value = currentTheme();
    darkMode.addEventListener('change', syncTheme);
    window.addEventListener('themechange', syncTheme);

    try {
      const { createMap } = await load();
      const firstTheme = theme.value;

      map = await createMap(canvas.value, { theme: firstTheme, labels, onHover, onPick });
      show();

      if (target) {
        map.flyTo(target);
      }

      if (theme.value !== firstTheme) {
        map.setTheme(theme.value);
      }
    } catch (error) {
      // Without WebGL there is no map, but the list works. Any other reason is a defect.
      if (error.name === 'GPUInitializationError') {
        console.warn(error);
      } else {
        reportError(error);
      }

      noMap.value = true;
    }
  });
  onUnmounted(() => {
    darkMode.removeEventListener('change', syncTheme);
    window.removeEventListener('themechange', syncTheme);
    map?.remove();
  });

  // Without a point, a map that is still loading stays where it is.
  function flyTo(point) {
    target = point;

    if (point) {
      map?.flyTo(point);
    }
  }

  return { theme, noMap, flyTo };
}

// The tip stays inside the map.
export const tipSides = (point, canvas) => ({
  'is-right': point.x < 250,
  'is-above': point.y > canvas.clientHeight - 170,
});
