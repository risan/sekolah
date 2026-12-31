// Scrolls a row of choices sideways, never the page, until the selected one is in view.
export function showSelected(list) {
  const selected = list.querySelector('[aria-pressed="true"]');

  if (!selected) {
    return;
  }

  const outer = list.getBoundingClientRect();
  const inner = selected.getBoundingClientRect();
  const left = inner.left - outer.left;
  const right = inner.right - outer.right;

  if (left < 0) {
    list.scrollLeft += left;
  } else if (right > 0) {
    list.scrollLeft += right;
  }
}
