<script setup>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { formatMeasure, formatNumber } from '../lib/format.js';
import { COMPARED } from '../lib/levels.js';
import { rampColor, rampColors, UNKNOWN } from '../lib/map-colors.js';
import { MEASURES, ranksOf } from '../lib/measures.js';
import { tipSides, useMap } from '../lib/use-map.js';
import { useUrlState } from '../lib/use-url-state.js';
import SchoolSearch from './SchoolSearch.vue';
import SegFilter from './SegFilter.vue';
import '../styles/explorer.css';

const { regions, fields, stats, country, labels } = defineProps({
  // { code, name, province, href }
  regions: { type: Array, required: true },
  // The names of the numbers in `stats`.
  fields: { type: Array, required: true },
  // By region code and type, a list of numbers.
  stats: { type: Object, required: true },
  // The same for the whole country, by type.
  country: { type: Object, required: true },
  labels: { type: Object, required: true },
});

const { locale } = labels;
const measure = ref('perClass');
const type = ref(COMPARED[0]);
const selected = ref('');
const search = ref('');
const borders = shallowRef([]);
const failed = ref(false);
const hovered = ref(null);
const canvas = ref(null);
const list = ref(null);

const { theme, noMap } = useMap({
  canvas,
  scene: computed(() => scene.value),
  labels,
  load: () => import('../lib/map-canvas.js'),
  onHover: hoverMap,
  onPick: pick,
});

const options = (names, texts) => names.map((value) => ({ value, label: texts?.[value] ?? value }));
const factsOf = (numbers) => Object.fromEntries(fields.map((field, index) => [field, numbers[index]]));
const format = (value, name = measure.value) => formatMeasure(value, MEASURES[name].isShare, locale);
const limits = computed(() => MEASURES[measure.value].limits[type.value]);
const fill = (text) => text.replace('{type}', type.value);

// All regions with their rank, the highest first. Those without a number come last.
const ranked = computed(() => {
  const all = regions
    .map((region) => {
      const facts = factsOf(stats[region.code][type.value]);

      return { ...region, facts, value: facts[measure.value] };
    })
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const ranks = ranksOf(all.map(({ value }) => value));

  return all.map((region, index) => ({ ...region, rank: region.value === null ? '–' : ranks[index] }));
});
const national = computed(() => factsOf(country[type.value])[measure.value]);
const scene = computed(() => ({
  shapes: borders.value,
  colors: Object.fromEntries(
    ranked.value.map(({ code, value }) => [
      code,
      value === null ? UNKNOWN[theme.value] : rampColor(value, limits.value, theme.value),
    ]),
  ),
  selected: selected.value,
}));
const legend = computed(() =>
  rampColors(limits.value, theme.value).map((color, index) => ({
    color,
    text: index ? `${limits.value[index - 1]}${MEASURES[measure.value].isShare ? '%' : ''}` : '',
  })),
);

async function loadBorders() {
  failed.value = false;

  try {
    const { loadBorders: load } = await import('../lib/borders.js');

    borders.value = await load();
  } catch (error) {
    console.warn(error);
    failed.value = true;
  }
}

const target = computed(() => ranked.value.find(({ code }) => code === hovered.value?.code));

function hoverMap(code, point) {
  hovered.value = code ? { code, sides: tipSides(point, canvas.value), x: point.x, y: point.y } : null;
}

async function pick(code) {
  hovered.value = null;
  selected.value = stats[code] ? code : '';
  search.value = '';
  await nextTick();
  list.value?.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
}

function toggle(code) {
  selected.value = code === selected.value ? '' : code;
}

useUrlState({
  lihat: { state: measure, allows: (value) => Object.hasOwn(MEASURES, value), initial: () => 'perClass' },
  jenjang: { state: type, allows: (value) => COMPARED.includes(value), initial: () => COMPARED[0] },
  daerah: { state: selected, allows: (value) => Object.hasOwn(stats, value), initial: () => '' },
});
onMounted(loadBorders);
</script>

<template>
  <div class="map-page" :style="{ '--map-icon-filter': theme === 'dark' ? 'invert(1)' : 'none' }">
    <div class="map-view">
      <div ref="canvas" class="map-canvas"></div>
      <p v-if="noMap" class="map-message">{{ labels.noMap }}</p>
      <div class="map-card">
        <SegFilter
          v-model="measure"
          :options="options(Object.keys(MEASURES), labels.measures)"
          :label="labels.measuresLabel"
        />
        <SegFilter v-model="type" :options="options(COMPARED)" :label="labels.typeLabel" />
      </div>
      <div
        v-if="hovered && target"
        :class="['map-tip', hovered.sides]"
        :style="{ left: `${hovered.x}px`, top: `${hovered.y}px` }"
      >
        <span>{{ target.name }}</span>
        <strong>{{ format(target.value) }}</strong>
        <span>{{ labels.measures[measure] }}, {{ type }}</span>
      </div>
      <div v-if="!noMap" class="map-legend">
        <p>{{ fill(labels.legends[measure]) }}</p>
        <ol>
          <li v-for="step in legend" :key="step.color">
            <span class="swatch" :style="{ background: step.color }"></span><span>{{ step.text }}</span>
          </li>
        </ol>
      </div>
    </div>
    <section class="map-panel" :aria-label="labels.title">
      <div>
        <h1 class="page-title">{{ labels.title }}</h1>
        <p class="lede">{{ labels.lede }}</p>
      </div>
      <SchoolSearch v-model="search" :regions="regions" :labels="labels" />
      <template v-if="!search.trim()">
        <p v-if="failed" role="alert">
          {{ labels.failed }} <button class="btn" type="button" @click="loadBorders">{{ labels.retry }}</button>
        </p>
        <p class="explain">
          <strong>{{ fill(labels.totals[measure]).replace('{value}', format(national)) }}</strong>
          {{ labels.explain[measure] }}
        </p>
        <ol ref="list" class="food-list region-list">
          <li v-for="region in ranked" :key="region.code" :class="{ 'is-selected': region.code === selected }">
            <button type="button" :aria-expanded="region.code === selected" @click="toggle(region.code)">
              <span class="rank">{{ region.rank }}</span>
              <span
                >{{ region.name
                }}<small
                  >{{ region.province }} · {{ formatNumber(region.facts.schools, locale) }} {{ type }}</small
                ></span
              >
              <strong class="food-price">{{ format(region.value) }}</strong>
            </button>
            <div v-if="region.code === selected" class="region-facts">
              <dl>
                <div>
                  <dt>{{ fill(labels.schools) }}</dt>
                  <dd>{{ formatNumber(region.facts.schools, locale) }}</dd>
                </div>
                <div v-for="name in Object.keys(MEASURES)" :key="name">
                  <dt>{{ labels.measures[name] }}</dt>
                  <dd>{{ format(region.facts[name], name) }}</dd>
                </div>
              </dl>
              <a class="btn" :href="region.href">{{ labels.open }} {{ region.name }}</a>
            </div>
          </li>
        </ol>
      </template>
    </section>
  </div>
</template>

<style scoped>
.swatch {
  display: block;
}
.explain strong {
  display: block;
  color: var(--ink);
}
.region-list > li {
  flex-wrap: wrap;
  /* On a phone, the header and the menu cover the ends of the screen. */
  scroll-margin: calc(var(--header-h) + var(--s-2)) 0 80px;
}
.region-list button {
  grid-template-columns: 30px minmax(0, 1fr) auto;
}
.region-list small {
  display: block;
  color: var(--muted);
  font-size: var(--fs-xs);
}
/* With digits of one width, a comma gets that width too. */
.region-list .food-price {
  font-variant-numeric: normal;
}
.rank {
  color: var(--muted);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
.region-facts {
  flex: 0 0 100%;
  padding: var(--s-2) 12px var(--s-4) 50px;
  font-size: var(--fs-sm);
}
.region-facts dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3) var(--s-4);
  margin: 0 0 var(--s-4);
}
.region-facts dt {
  color: var(--muted);
  font-size: var(--fs-xs);
}
.region-facts dd {
  margin: 0;
  font-weight: var(--fw-strong);
}
/* The links of the other lists are icons. */
.region-facts a {
  display: inline-flex;
  width: auto;
  height: auto;
  min-height: var(--control-h);
  margin: 0;
  color: var(--ink);
  white-space: normal;
}
</style>
