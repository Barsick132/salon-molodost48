<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import ActivityGrid from './ActivityGrid.vue';
import { NativeSelect } from '@/components/ui';
import {
  actionLabels,
  areaLabels,
  pageLabels,
  type AnalyticsReport,
  type MetricPage,
  type MetricAction,
} from '@/types/analytics';
import { count, formatRate, percent } from '@/utils/analyticsReport';

const props = defineProps<{ report: AnalyticsReport }>();
const tabs = {
  pages: 'Страницы',
  clicks: 'Клики',
  sources: 'Источники',
  entries: 'Входы',
  devices: 'Устройства',
  activity: 'По времени',
};
const descriptions = {
  pages:
    'Конверсия на странице учитывает только целевые действия на ней. Нажмите число кликов, чтобы узнать подробности.',
  clicks: 'Где и на что нажимали гости. Повторные нажатия за один визит учитываются отдельно.',
  sources: 'Откуда пришли гости и в скольких визитах они совершили целевое действие.',
  entries:
    'Первая просмотренная за визит страница в этом периоде. Цель могла быть достигнута на любой странице.',
  activity:
    'Число визитов за каждый час по времени Липецка. Выберите ячейку, чтобы увидеть просмотры, клики и конверсию.',
  devices: 'С каких устройств заходят гости и как часто переходят к записи или связи с салоном.',
};
type Tab = keyof typeof tabs;
const section = ref<HTMLElement>();
const tab = ref<Tab>('pages');
const pageFilter = ref<MetricPage | ''>('');
const action = ref<MetricAction | ''>('');
const search = ref('');
const limit = ref(10);
function reset() {
  pageFilter.value = '';
  action.value = '';
  search.value = '';
}
watch(() => props.report, reset);
watch([tab, pageFilter, action, search, () => props.report], () => {
  limit.value = 10;
});

function showClicks(filter: { page?: MetricPage; action?: MetricAction }) {
  reset();
  tab.value = 'clicks';
  pageFilter.value = filter.page ?? '';
  action.value = filter.action ?? '';
  nextTick(() => {
    section.value?.focus({ preventScroll: true });
    section.value?.scrollIntoView({ block: 'start' });
  });
}
defineExpose({ showClicks });

const segments = computed(() => {
  if (tab.value === 'clicks' || tab.value === 'activity') return [];
  const data =
    tab.value === 'pages'
      ? props.report.pages.map((row) => ({ ...row, label: pageLabels[row.page] }))
      : props.report[tab.value].map((row) => ({ ...row, page: undefined }));
  return data.sort((a, b) => (tab.value === 'pages' ? b.views - a.views : b.visits - a.visits));
});
const actions = computed(() => [...new Set(props.report.clicks.map((row) => row.action))]);
const pages = computed(() => [...new Set(props.report.clicks.map((row) => row.page))]);
// Keep normal captions clean. Show an identifier when two different objects
// share the same caption, including pre-migration rows with no recorded ID.
const ambiguous = computed(() => {
  const ids = new Map<string, string>();
  const labels = new Set<string>();
  for (const { target, targetId = '' } of props.report.clicks) {
    if (ids.has(target) && ids.get(target) !== targetId) labels.add(target);
    ids.set(target, targetId);
  }
  return labels;
});
const clicks = computed(() => {
  const q = search.value.trim().toLowerCase();
  return props.report.clicks
    .filter(
      (row) =>
        (!pageFilter.value || pageFilter.value === row.page) &&
        (!action.value || action.value === row.action) &&
        (!q ||
          [
            row.target,
            row.targetId ?? '',
            areaLabels[row.area],
            pageLabels[row.page],
            actionLabels[row.action],
          ].some((label) => label.toLowerCase().includes(q))),
    )
    .sort((a, b) => b.clicks - a.clicks);
});
</script>

<template>
  <section class="breakdown" tabindex="-1" ref="section" aria-label="Детализация">
    <div class="tabs" role="group" aria-label="Разделы отчёта">
      <button
        v-for="(label, key) in tabs"
        :key="key"
        type="button"
        :aria-pressed="tab === key"
        @click="tab = key"
      >
        {{ label }}
      </button>
    </div>
    <p>{{ descriptions[tab] }}</p>
    <ActivityGrid v-if="tab === 'activity'" :items="report.activity" />
    <template v-else-if="tab === 'clicks'">
      <div class="filters" v-if="report.clicks.length">
        <NativeSelect v-model="pageFilter" aria-label="Страница">
          <option value="">Все страницы</option>
          <option v-for="key in pages" :key="key" :value="key">{{ pageLabels[key] }}</option>
        </NativeSelect>
        <NativeSelect v-model="action" aria-label="Действие">
          <option value="">Все действия</option>
          <option v-for="key in actions" :key="key" :value="key">{{ actionLabels[key] }}</option>
        </NativeSelect>
        <input
          v-model="search"
          type="search"
          class="field__input"
          aria-label="Поиск по кликам"
          placeholder="Поиск по кликам"
        />
        <button
          type="button"
          class="btn"
          :disabled="!action && !pageFilter && !search"
          @click="reset"
        >
          Сбросить
        </button>
      </div>
      <p v-if="!clicks.length" role="status">
        {{
          report.clicks.length ? 'По этим фильтрам кликов нет.' : 'За этот период кликов пока нет.'
        }}
      </p>
      <template v-else>
        <table aria-label="Клики по элементам" class="clicks">
          <thead>
            <tr>
              <th>Действие</th>
              <th>Страница и место</th>
              <th>Клики</th>
              <th>Визиты</th>
              <th>Посетители</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in clicks.slice(0, limit)" :key="index">
              <th scope="row">
                {{ actionLabels[row.action]
                }}<span v-if="row.target"
                  >{{ row.target
                  }}<template v-if="ambiguous.has(row.target)">
                    ·
                    <abbr v-if="row.targetId" :title="row.targetId">{{
                      row.targetId.split('-').at(-1)
                    }}</abbr>
                    <template v-else>без ID</template>
                  </template>
                </span>
              </th>
              <td class="area">
                {{ pageLabels[row.page] }}<span>{{ areaLabels[row.area] }}</span>
              </td>
              <td data-label="Клики">{{ count(row.clicks) }}</td>
              <td data-label="Визиты">{{ count(row.visits) }}</td>
              <td data-label="Посетители">{{ count(row.visitors) }}</td>
            </tr>
          </tbody>
        </table>
        <button v-if="clicks.length > limit" class="btn more" type="button" @click="limit += 10">
          Показать ещё {{ Math.min(clicks.length - limit, 10) }} из
          {{ count(clicks.length - limit) }}
        </button>
      </template>
    </template>
    <p v-else-if="!segments.length" role="status">Нет данных для этого раздела.</p>
    <table v-else :aria-label="tabs[tab]">
      <thead>
        <tr>
          <th>{{ tab === 'entries' ? 'Страницы входа' : tabs[tab] }}</th>
          <th>Посетители</th>
          <th>Визиты</th>
          <th>Просмотры</th>
          <th>Клики</th>
          <th>К записи</th>
          <th>Конверсия</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in segments" :key="row.label">
          <th scope="row">{{ row.label }}</th>
          <td data-label="Посетители">{{ count(row.visitors) }}</td>
          <td data-label="Визиты">{{ count(row.visits) }}</td>
          <td data-label="Просмотры">{{ count(row.views) }}</td>
          <td data-label="Клики">
            <button
              type="button"
              v-if="row.page && row.clicks"
              :aria-label="'Клики на странице «' + row.label + '» · ' + row.clicks"
              @click="showClicks({ page: row.page })"
            >
              {{ count(row.clicks) }}
            </button>
            <template v-else>{{ count(row.clicks) }}</template>
          </td>
          <td data-label="К записи">{{ count(row.bookings) }}</td>
          <td data-label="Конверсия">{{ formatRate(percent(row.converted, row.visits)) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.breakdown {
  container-type: inline-size;
  scroll-margin-top: 5rem;
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0 clamp(0.8rem, 2.4cqi, 2rem);
  border-bottom: 1px solid var(--color-border);
}
.tabs button {
  min-height: 44px;
  color: var(--color-text-muted);
  font-weight: 650;
  border-bottom: 3px solid transparent;
}
.tabs button[aria-pressed='true'] {
  border-color: var(--color-link);
  color: var(--color-text-primary);
}
.tabs button:hover {
  color: var(--color-link);
}
p {
  margin: 1rem 0;
  color: var(--color-text-secondary);
  font-size: 0.94rem;
}
.filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  align-items: center;
  gap: 0.65rem;
  margin-bottom: 1rem;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: right;
}
td,
th {
  padding: 0.85rem 0.6rem;
  vertical-align: middle;
  overflow-wrap: normal;
}
th:first-child,
.area {
  text-align: left;
  overflow-wrap: anywhere;
  padding-left: 0;
}
td:last-child,
th:last-child {
  padding-right: 0;
}
thead th,
th span,
td span {
  color: var(--color-text-muted);
  font-size: 0.875rem;
  font-weight: 500;
}
td span,
th span {
  display: block;
  margin-top: 0.15rem;
}
tbody tr {
  border-top: 1px solid var(--color-border);
}
tbody tr:last-child td,
tbody tr:last-child th {
  padding-bottom: 0;
}
td button {
  min-width: 44px;
  min-height: 44px;
  margin: -0.6rem;
  padding: 0.6rem;
  text-align: right;
  text-decoration: underline;
  text-underline-offset: 0.22em;
  color: var(--color-link);
  font-weight: 650;
}
.more {
  margin-top: 1rem;
}
@container (max-width:49rem) {
  .filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  table,
  tbody {
    display: block;
  }
  tbody tr {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.55rem;
    padding-block: 1rem;
  }
  tbody tr:last-child {
    padding-bottom: 0;
  }
  th,
  td {
    text-align: left;
    padding: 0;
    overflow-wrap: anywhere;
  }
  th,
  .area {
    grid-column: 1/-1;
  }
  th span,
  td span {
    display: inline;
  }
  th span:before,
  td span:before {
    content: ' · ';
  }
  td[data-label]::before {
    content: attr(data-label);
    display: block;
    color: var(--color-text-muted);
    font-size: 0.875rem;
  }
  td button {
    text-align: left;
    margin: 0;
    min-height: 1.5rem;
    padding: 0;
  }
}
@container (max-width:26rem) {
  .filters {
    grid-template-columns: minmax(0, 1fr);
  }
  tbody tr {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tabs button {
    font-size: 0.94rem;
  }
}
</style>
