<script setup>
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { parseCsv } from '../lib/csv.js';
import { formatNumber, formatRatio } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { levelOf, LEVELS } from '../lib/levels.js';
import { NPSN } from '../lib/search.js';
import { tipSides, useMap } from '../lib/use-map.js';
import { useUrlState } from '../lib/use-url-state.js';
import SelectBox from './SelectBox.vue';
import '../styles/explorer.css';

const { code, districts, osm, labels } = defineProps({
  code: { type: String, required: true },
  // { code, name }
  districts: { type: Array, required: true },
  // The points from OpenStreetMap: { npsn, lat, lng }.
  osm: { type: Array, required: true },
  labels: { type: Object, required: true },
});

const { locale } = labels;
const ALL = 'semua';
const PAGE = 50;
const NO_GRADE = 'tanpa';
const search = ref('');
const level = ref(ALL);
const status = ref(ALL);
const grade = ref(ALL);
const district = ref(ALL);
const sort = ref('students');
const selected = ref('');
const shown = ref(PAGE);
const schools = shallowRef(null);
const failed = ref(false);
const isUnknown = ref(false);
const hovered = ref(null);
const canvas = ref(null);
const table = ref(null);

const { theme, noMap, flyTo } = useMap({
  canvas,
  scene: computed(() => scene.value),
  labels,
  load: () => import('../lib/school-canvas.js'),
  onHover: hoverMap,
  // A dot can be from the filter before.
  onPick: (npsn) => (!npsn || byNpsn.value.has(npsn)) && pick(npsn),
});

const districtNames = new Map(districts.map((item) => [item.code, item.name]));
const optionsOf = (all, items) => [{ value: ALL, label: all }, ...items];
const numberOf = (text) => (text ? Number(text) : null);
const ratioOf = (part, whole) => (part && whole ? part / whole : null);

function read(text) {
  const points = new Map(osm.map((point) => [point.npsn, point]));

  return parseCsv(text).map((row) => {
    const [students, classes, teachers] = [row.students, row.classes, row.teachers].map(numberOf);
    const other = points.get(row.npsn);
    const { lat, lng } = other ?? row;

    return {
      ...row,
      level: levelOf(row.type),
      district: districtNames.get(row.district_code) ?? '',
      students,
      classes,
      teachers,
      perClass: ratioOf(students, classes),
      perTeacher: ratioOf(students, teachers),
      place: other ? 'osm' : row.position,
      point: lat ? { lat: Number(lat), lng: Number(lng) } : null,
      text: `${row.name} ${row.npsn} ${row.type} ${row.village} ${row.address}`.toLowerCase(),
    };
  });
}

async function load() {
  failed.value = false;

  try {
    const response = await fetch(`/csv/${code}.csv?v=${labels.revision}`);

    if (!response.ok) {
      throw new Error(`Schools: ${response.status}`);
    }

    schools.value = read(await response.text());
  } catch (error) {
    console.warn(error);
    failed.value = true;

    return;
  }

  // The only type of its level has no choice of its own.
  if (!levelOptions.value.some(({ value }) => value === level.value)) {
    const other = levelOf(level.value);

    level.value = levelOptions.value.some(({ value }) => value === other) ? other : ALL;
    await nextTick();
  }

  // From a link, such as one of the search.
  if (selected.value) {
    const isThere = schools.value.some(({ npsn }) => npsn === selected.value);

    isUnknown.value = !isThere;
    await select(isThere ? selected.value : '');
  }
}

const SORTS = {
  name: (a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }),
  // The highest first, and the schools without a number last.
  ...Object.fromEntries(
    ['students', 'perClass', 'perTeacher'].map((field) => [field, (a, b) => (b[field] ?? -1) - (a[field] ?? -1)]),
  ),
};
const rows = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);

  return (schools.value ?? [])
    .filter(
      (school) =>
        [ALL, school.level, school.type].includes(level.value) &&
        [ALL, school.status].includes(status.value) &&
        [ALL, school.accreditation || NO_GRADE].includes(grade.value) &&
        [ALL, school.district_code].includes(district.value) &&
        words.every((word) => school.text.includes(word)),
    )
    .sort((a, b) => SORTS[sort.value](a, b) || SORTS.name(a, b));
});
// The first rows, and above them the open school when it is further down.
const visible = computed(() => {
  const first = rows.value.slice(0, shown.value);
  const open = byNpsn.value.get(selected.value);

  return open && !first.includes(open) ? [open, ...first] : first;
});
const dots = computed(() =>
  rows.value
    .filter(({ point }) => point)
    .map(({ npsn, point, place }) => ({ npsn, ...point, isExact: place !== 'district' })),
);
const scene = computed(() => ({ dots: dots.value, selected: selected.value }));
const byNpsn = computed(() => new Map(rows.value.map((school) => [school.npsn, school])));
const target = computed(() => byNpsn.value.get(hovered.value?.npsn));
// The other schools with the same point: only one of them can be picked on the map.
const together = computed(() => {
  const open = byNpsn.value.get(selected.value);

  return open?.point
    ? rows.value.filter(
        ({ npsn, point }) => npsn !== open.npsn && point?.lat === open.point.lat && point.lng === open.point.lng,
      )
    : [];
});
const levelOptions = computed(() => {
  const here = new Set(schools.value?.map(({ type }) => type));

  return optionsOf(
    labels.allLevels,
    Object.entries(LEVELS)
      .map(([value, types]) => ({ value, types: types.filter((type) => here.has(type)) }))
      .filter(({ types }) => types.length)
      .flatMap(({ value, types }) => [
        { value, label: labels.levels[value] },
        ...(types.length > 1 ? types.map((type) => ({ value: type, label: `– ${type}` })) : []),
      ]),
  );
});
const isLevel = (value) => value === ALL || Object.hasOwn(LEVELS, value) || levelOf(value) !== undefined;
const isFiltered = computed(
  () => search.value !== '' || [level, status, grade, district].some(({ value }) => value !== ALL),
);

function clear() {
  search.value = '';
  [level, status, grade, district].forEach((filter) => {
    filter.value = ALL;
  });
}

function hoverMap(npsn, point) {
  hovered.value = npsn ? { npsn, sides: tipSides(point, canvas.value), x: point.x, y: point.y } : null;
}

/** Opens a school. One from the map or a link goes to the top of the screen, so that its details are in view. */
async function select(npsn, block = 'start') {
  selected.value = npsn;

  if (!npsn) {
    flyTo(null);

    return;
  }

  if (!byNpsn.value.has(npsn)) {
    clear();
    await nextTick();
  }

  flyTo(byNpsn.value.get(npsn).point);
  await nextTick();
  table.value?.querySelector('.is-selected')?.scrollIntoView({ block });
}

function pick(npsn, block) {
  hovered.value = null;
  isUnknown.value = false;
  select(npsn, block);
}

const toggle = (npsn) => pick(npsn === selected.value ? '' : npsn, 'nearest');

useUrlState({
  cari: { state: search, allows: () => true, initial: () => '' },
  jenjang: { state: level, allows: isLevel, initial: () => ALL },
  status: { state: status, allows: (value) => Object.hasOwn(labels.statuses, value), initial: () => ALL },
  akreditasi: { state: grade, allows: (value) => ['A', 'B', 'C', NO_GRADE].includes(value), initial: () => ALL },
  kecamatan: { state: district, allows: (value) => districtNames.has(value), initial: () => ALL },
  urut: { state: sort, allows: (value) => Object.hasOwn(SORTS, value), initial: () => 'students' },
  npsn: { state: selected, allows: (value) => NPSN.test(value), initial: () => '' },
});
watch([search, level, status, grade, district, sort], () => {
  shown.value = PAGE;

  if (schools.value && selected.value && !byNpsn.value.has(selected.value)) {
    selected.value = '';
    flyTo(null);
  }
});
onMounted(load);

const COLUMNS = ['name', 'students', 'perClass', 'perTeacher'];
const mapHref = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
</script>

<template>
  <div>
    <div class="filters">
      <input v-model="search" type="search" :placeholder="labels.search" :aria-label="labels.search" />
      <SelectBox id="level" v-model="level" :label="labels.level" :options="levelOptions" is-label-hidden />
      <SelectBox
        id="status"
        v-model="status"
        :label="labels.status"
        :options="
          optionsOf(
            labels.allStatuses,
            Object.entries(labels.statuses).map(([value, label]) => ({ value, label })),
          )
        "
        is-label-hidden
      />
      <SelectBox
        id="grade"
        v-model="grade"
        :label="labels.grade"
        :options="
          optionsOf(labels.allGrades, [
            ...['A', 'B', 'C'].map((value) => ({ value, label: `${labels.grade} ${value}` })),
            { value: NO_GRADE, label: labels.noGrade },
          ])
        "
        is-label-hidden
      />
      <SelectBox
        id="district"
        v-model="district"
        :label="labels.district"
        :options="
          optionsOf(
            labels.allDistricts,
            districts.map((item) => ({ value: item.code, label: item.name })),
          )
        "
        is-label-hidden
      />
    </div>
    <p v-if="failed" role="alert">
      {{ labels.failed }} <button class="btn" type="button" @click="load">{{ labels.retry }}</button>
    </p>
    <p v-if="isUnknown" class="notice" role="status">{{ labels.unknown }}</p>
    <p class="count muted small" role="status">
      <template v-if="schools">
        {{ labels.count.replace('{count}', formatNumber(rows.length, locale)) }}
        {{ labels.onMap.replace('{count}', formatNumber(dots.length, locale)) }}
        <button v-if="isFiltered" class="link" type="button" @click="clear">{{ labels.clear }}</button>
      </template>
      <template v-else-if="!failed">{{ labels.loading }}</template>
    </p>
    <div class="columns">
      <div
        class="map-page school-map"
        :style="{ '--map-icon-filter': theme === 'dark' ? 'invert(1)' : 'none' }"
        role="region"
        :aria-label="labels.mapLabel"
      >
        <div class="map-view">
          <div ref="canvas" class="map-canvas"></div>
          <p v-if="noMap" class="map-message">{{ labels.noMap }}</p>
          <div
            v-if="hovered && target"
            :class="['map-tip', hovered.sides]"
            :style="{ left: `${hovered.x}px`, top: `${hovered.y}px` }"
          >
            <strong>{{ target.name }}</strong>
            <span>{{ target.type }} · {{ labels.statuses[target.status] }}</span>
          </div>
          <ul v-if="!noMap" class="dot-legend">
            <li><span class="dot"></span>{{ labels.dotExact }}</li>
            <li><span class="dot is-hollow"></span>{{ labels.dotDistrict }}</li>
          </ul>
        </div>
      </div>
      <div class="list">
        <div class="table-scroll">
          <table ref="table" class="tbl">
            <thead>
              <tr>
                <th
                  v-for="column in COLUMNS"
                  :key="column"
                  scope="col"
                  :class="['is-sort', { num: column !== 'name' }, `col-${column}`]"
                  :aria-sort="sort === column ? (column === 'name' ? 'ascending' : 'descending') : undefined"
                >
                  <button type="button" @click="sort = column">{{ labels.columns[column] }}</button>
                </th>
                <th scope="col" class="num" :title="labels.grade">{{ labels.gradeShort }}</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="school in visible" :key="school.npsn">
                <tr :class="{ 'is-selected': school.npsn === selected }" @click="toggle(school.npsn)">
                  <td>
                    <button
                      class="name"
                      type="button"
                      :aria-expanded="school.npsn === selected"
                      @click.stop="toggle(school.npsn)"
                    >
                      {{ school.name }}
                    </button>
                    <small>{{ school.type }} · {{ labels.statuses[school.status] }} · {{ school.village }}</small>
                  </td>
                  <td class="num">{{ school.students === null ? '–' : formatNumber(school.students, locale) }}</td>
                  <td class="num col-perClass">{{ formatRatio(school.perClass, locale) }}</td>
                  <td class="num col-perTeacher">{{ formatRatio(school.perTeacher, locale) }}</td>
                  <td class="num">{{ school.accreditation || '–' }}</td>
                </tr>
                <tr v-if="school.npsn === selected" class="details">
                  <td colspan="5">
                    <dl>
                      <div>
                        <dt>NPSN</dt>
                        <dd class="mono">{{ school.npsn }}</dd>
                      </div>
                      <div v-for="field in ['students', 'classes', 'teachers']" :key="field">
                        <dt>{{ labels.columns[field] }}</dt>
                        <dd>{{ school[field] === null ? '–' : formatNumber(school[field], locale) }}</dd>
                      </div>
                      <div>
                        <dt>{{ labels.columns.perClass }}</dt>
                        <dd>{{ formatRatio(school.perClass, locale) }}</dd>
                      </div>
                      <div>
                        <dt>{{ labels.columns.perTeacher }}</dt>
                        <dd>{{ formatRatio(school.perTeacher, locale) }}</dd>
                      </div>
                      <div class="is-wide">
                        <dt>{{ labels.address }}</dt>
                        <dd>
                          {{ [school.address, school.village, school.district].filter(Boolean).join(', ') }}
                        </dd>
                      </div>
                    </dl>
                    <p v-if="school.students === null" class="muted small">{{ labels.noStudents }}</p>
                    <p class="muted small">{{ labels.places[school.place || 'none'] }}</p>
                    <p v-if="together.length" class="muted small">
                      {{ labels.together }}
                      <template v-for="(other, index) in together" :key="other.npsn"
                        >{{ index ? ', ' : ''
                        }}<button class="link" type="button" @click="pick(other.npsn)">
                          {{ other.name }}
                        </button></template
                      >.
                    </p>
                    <p class="links">
                      <a v-if="school.point" class="btn" :href="mapHref(school.point)" rel="noopener"
                        ><span v-html="icon('map-pin', { size: 15 })"></span>Google Maps</a
                      >
                      <a
                        class="btn"
                        :href="`https://referensi.data.kemendikdasmen.go.id/satpen/detail/${school.npsn}`"
                        rel="noopener"
                        ><span v-html="icon('external-link', { size: 15 })"></span>{{ labels.ministry }}</a
                      >
                    </p>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <p v-if="schools && !rows.length" class="muted">{{ labels.noMatches }}</p>
        <button v-if="rows.length > shown" class="btn more" type="button" @click="shown += PAGE">
          {{ labels.more.replace('{count}', formatNumber(rows.length - shown, locale)) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: minmax(200px, 1.6fr) repeat(4, minmax(0, 1fr));
  gap: var(--s-3);
}
.filters :deep(.picker-button) {
  width: 100%;
}
.count {
  margin: var(--s-3) 0;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 42%);
  gap: var(--s-4);
  align-items: start;
}
.list {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
}
.school-map {
  position: sticky;
  top: calc(var(--header-h) + var(--s-4));
  display: block;
  grid-column: 2;
  height: calc(100vh - var(--header-h) - 2 * var(--s-4));
  max-height: 760px;
  overflow: hidden;
  border: 1px solid var(--rule);
  border-radius: var(--r-2);
}
@supports (height: 1svh) {
  .school-map {
    height: calc(100svh - var(--header-h) - 2 * var(--s-4));
  }
}
.school-map .map-view {
  height: 100%;
  border: 0;
}
.dot-legend {
  position: absolute;
  top: var(--s-3);
  left: var(--s-3);
  display: grid;
  gap: var(--s-1);
  margin: 0;
  padding: var(--s-2) var(--s-3);
  border: 1px solid var(--rule);
  border-radius: var(--r-2);
  background: var(--surface);
  color: var(--ink-2);
  font-size: var(--fs-xs);
  list-style: none;
}
.dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: var(--s-3);
  border: 1.5px solid var(--accent);
  border-radius: 50%;
  background: var(--accent);
}
.dot.is-hollow {
  background: var(--surface);
}
.map-tip strong {
  font-size: var(--fs-sm);
}
.is-sort {
  padding: 0;
}
.is-sort button {
  width: 100%;
  height: 32px;
  padding: 0 var(--s-4);
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-align: inherit;
  text-transform: inherit;
  cursor: pointer;
}
.is-sort button:hover {
  color: var(--ink);
}
.is-sort[aria-sort] {
  color: var(--ink);
}
.is-sort[aria-sort] button::after {
  content: ' ↓';
  color: var(--check);
}
.is-sort[aria-sort='ascending'] button::after {
  content: ' ↑';
}
tbody tr:not(.details) {
  cursor: pointer;
  scroll-margin: calc(var(--header-h) + var(--s-2)) 0 80px;
}
tbody tr:not(.details):hover {
  background: var(--accent-wash);
}
tbody tr.is-selected {
  --muted: var(--ink-2);

  background: var(--option-active);
}
.name {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: var(--fw-label);
  text-align: left;
  cursor: pointer;
}
td small {
  display: block;
  color: var(--muted);
  font-size: var(--fs-xs);
}
.details dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-3) var(--s-4);
  margin: 0 0 var(--s-3);
}
.details dt {
  color: var(--muted);
  font-size: var(--fs-xs);
}
.details dd {
  margin: 0;
  font-weight: var(--fw-strong);
}
.is-wide {
  grid-column: 1 / -1;
}
.is-wide dd {
  font-weight: var(--fw-body);
}
.links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-3);
  margin-top: var(--s-3);
}
.links span {
  display: flex;
}
.more {
  width: 100%;
  margin-top: var(--s-3);
}
@media (max-width: 899px) {
  .filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filters > :first-child {
    grid-column: 1 / -1;
  }
  .columns {
    grid-template-columns: minmax(0, 1fr);
  }
  .school-map {
    position: static;
    grid-column: 1;
    height: 300px;
  }
  .list {
    grid-row: auto;
  }
}
/* A phone, and a list beside the map on a small screen, has room for the name, the students and the accreditation. The rest is in the details. */
@media (max-width: 599px), (min-width: 900px) and (max-width: 1199px) {
  .col-perClass,
  .col-perTeacher {
    display: none;
  }
}
</style>
