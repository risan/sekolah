<script setup>
import { computed, ref, shallowRef, watch } from 'vue';
import { formatNumber } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { findSchools, wordsOf } from '../lib/search.js';

const { regions, labels } = defineProps({
  // { code, name, province, href }
  regions: { type: Array, required: true },
  labels: { type: Object, required: true },
});
const text = defineModel({ type: String, required: true });
const MOST = 30;
const MOST_REGIONS = 5;
const byCode = new Map(regions.map((region) => [region.code, region]));
const result = shallowRef(null);
const failed = ref(false);

const foundRegions = computed(() => {
  const words = text.value.toLowerCase().split(/\s+/).filter(Boolean);

  return words.length
    ? regions
        .filter(({ name, province }) => words.every((word) => `${name} ${province}`.toLowerCase().includes(word)))
        .slice(0, MOST_REGIONS)
    : [];
});
// Without words, such as "--", there is nothing to look for.
const hasWords = computed(() => wordsOf(text.value).length > 0);
const files = new Map();

function load(name) {
  if (!files.has(name)) {
    const file = fetch(`/cari/${name}.json?v=${labels.revision}`).then((response) => {
      if (!response.ok) {
        throw new Error(`Search: ${response.status}`);
      }

      return response.json();
    });

    files.set(name, file);
    // The next try asks again.
    file.catch(() => files.delete(name));
  }

  return files.get(name);
}

async function search() {
  const wanted = text.value;

  failed.value = false;

  if (!hasWords.value) {
    return;
  }

  try {
    const found = await findSchools(wanted, await load('index'), regions, load);

    // The reader can type on before the answer is there.
    if (wanted === text.value) {
      result.value = found;
    }
  } catch (error) {
    console.warn(error);

    if (wanted === text.value) {
      failed.value = true;
    }
  }
}

let timer;

watch(text, () => {
  // The schools of the search before must not be there to click.
  result.value = null;
  failed.value = false;
  clearTimeout(timer);
  timer = setTimeout(search, 120);
});

const count = computed(() => {
  const { schools } = result.value;
  const total = formatNumber(schools.length, labels.locale);

  return schools.length > MOST
    ? labels.searchFirst.replace('{shown}', MOST).replace('{count}', total)
    : labels.searchCount.replace('{count}', total);
});
</script>

<template>
  <div>
    <label class="search">
      <span class="visually-hidden">{{ labels.search }}</span>
      <span class="search-icon" v-html="icon('search', { size: 16 })"></span>
      <input
        v-model="text"
        type="search"
        :placeholder="labels.search"
        autocomplete="off"
        spellcheck="false"
        @focus.once="load('index').catch(() => {})"
      />
    </label>
    <div v-if="hasWords" class="results">
      <template v-if="foundRegions.length">
        <h2>{{ labels.searchRegions }}</h2>
        <ul class="food-list found">
          <li v-for="region in foundRegions" :key="region.code">
            <a :href="region.href">{{ region.name }}<small>{{ region.province }}</small></a>
          </li>
        </ul>
      </template>
      <h2>{{ labels.searchSchools }}</h2>
      <p v-if="failed" role="alert">
        {{ labels.failed }} <button class="btn" type="button" @click="search">{{ labels.retry }}</button>
      </p>
      <p v-else-if="!result" class="muted small">{{ labels.loading }}</p>
      <template v-else>
        <p class="muted small" role="status">
          <template v-if="result.needsMore">{{ labels.searchMore }}</template>
          <template v-else-if="!result.schools.length">{{ labels.searchNone }}</template>
          <template v-else>{{ count }}</template>
        </p>
        <ul v-if="result.schools.length" class="food-list found">
          <li v-for="school in result.schools.slice(0, MOST)" :key="school.npsn">
            <a :href="`${byCode.get(school.code).href}?npsn=${school.npsn}`"
              >{{ school.name }}<small>{{ school.type }} · {{ byCode.get(school.code).name }}</small></a
            >
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
.search-icon {
  position: absolute;
  top: 50%;
  left: var(--s-3);
  display: flex;
  color: var(--muted);
  transform: translateY(-50%);
  pointer-events: none;
}
.search input {
  padding-right: var(--s-3);
}
.results h2 {
  margin: var(--s-4) 0 var(--s-2);
  color: var(--muted);
  font-size: var(--fs-xs);
  font-weight: var(--fw-strong);
}
.results p {
  margin-bottom: var(--s-3);
}
.found a {
  display: block;
  place-items: start;
  width: 100%;
  margin: 0;
  padding: var(--s-3) var(--s-4);
  color: var(--ink);
  font-size: var(--fs-sm);
}
.found small {
  display: block;
  color: var(--muted);
  font-size: var(--fs-xs);
}
</style>
