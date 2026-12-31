// Keeps the choices of a reader in the address, so that a link shows the same thing.
import { onMounted, onUnmounted, watch } from 'vue';

// `fields` has for each name in the address: `state` (a ref), `allows` (does it take a value) and `initial` (a function). The order counts:
// what one takes can depend on the fields before it.
export function useUrlState(fields) {
  function restore() {
    const params = new URLSearchParams(location.search);

    for (const [name, { state, allows, initial }] of Object.entries(fields)) {
      state.value = params.has(name) && allows(params.get(name)) ? params.get(name) : initial();
    }
  }

  function save() {
    const url = new URL(location.href);

    for (const [name, { state, initial }] of Object.entries(fields)) {
      if (state.value === initial()) {
        url.searchParams.delete(name);
      } else {
        url.searchParams.set(name, state.value);
      }
    }

    history.replaceState(history.state, '', url);
  }

  onMounted(() => {
    window.addEventListener('popstate', restore);
    restore();
    // A value that is not allowed must not stay in the address.
    save();
    watch(
      Object.values(fields).map(({ state }) => state),
      save,
    );
  });
  onUnmounted(() => window.removeEventListener('popstate', restore));
}
