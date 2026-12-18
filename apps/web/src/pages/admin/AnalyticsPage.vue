<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { CalendarDays, ChartNoAxesColumn, Download, RefreshCw } from '@lucide/vue';
import { api } from '@/api/client';
import { analyticsToday, actionLabels, type AnalyticsReport } from '@/types/analytics';
import {
  changeText,
  count,
  dateRange,
  downloadReport,
  formatRate,
  localTime,
  metricNames,
  metrics,
  metricText,
  percent,
  shiftDay,
  type Metric,
} from '@/utils/analyticsReport';
import TrendChart from '@/components/admin/analytics/TrendChart.vue';
import ReportDetails from '@/components/admin/analytics/ReportDetails.vue';

const presets = [
  { key: 1, label: 'Сегодня' },
  { key: -1, label: 'Вчера' },
  { key: 7, label: '7 дней' },
  { key: 30, label: '30 дней' },
  { key: 90, label: '90 дней' },
] as const;
type Preset = (typeof presets)[number]['key'] | 'range';
const period = ref<Preset>(7);
const report = shallowRef<AnalyticsReport>();
const details = ref<InstanceType<typeof ReportDetails>>();
const loading = ref(false);
const failed = ref(false);
const metric = ref<Metric>('visitors');
const calendar = ref(false);
const today = ref(analyticsToday());
const oldest = computed(() => shiftDay(today.value, -89));
const from = ref('');
const to = ref('');
const applied = ref({ from: '', to: '' });
const valid = computed(
  () => from.value >= oldest.value && from.value <= to.value && to.value <= today.value,
);
const stats = computed(() => report.value?.current);
const comparison = computed(() => {
  const data = report.value;
  if (!data?.firstDay || data.firstDay > data.previousFrom || !data.previous.visits) return '';
  return dateRange(data.previousFrom, data.previousTo);
});

function toggleCalendar() {
  calendar.value = !calendar.value;
  if (!calendar.value) return;
  today.value = analyticsToday();
  from.value = report.value?.from ?? shiftDay(today.value, -6);
  to.value = report.value?.to ?? today.value;
}
function applyDates() {
  if (!valid.value) return;
  applied.value = { from: from.value, to: to.value };
  load('range');
}

let request: AbortController | undefined;
async function load(next: Preset = period.value) {
  calendar.value = false;
  today.value = analyticsToday();
  const yesterday = shiftDay(today.value, -1);
  const query =
    next === 'range'
      ? applied.value
      : next === -1
        ? { from: yesterday, to: yesterday }
        : { days: next };
  if (
    period.value !== next ||
    (next === 'range' &&
      (report.value?.from !== applied.value.from || report.value?.to !== applied.value.to))
  )
    report.value = undefined;
  period.value = next;
  loading.value = true;
  failed.value = false;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  try {
    const response = await api<AnalyticsReport>('/admin/analytics', {
      query,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!controller.signal.aborted) report.value = response;
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}
onMounted(() => load());
onBeforeUnmount(() => request?.abort());
</script>

<template>
  <div class="analytics">
    <header class="page-head">
      <div>
        <h1>Аналитика</h1>
        <p class="time" role="status">
          <template v-if="loading">Обновляем отчёт…</template>
          <template v-else-if="report"
            >Обновлено в {{ localTime(report.generatedAt) }} · Время Липецка</template
          >
        </p>
      </div>
      <div class="actions">
        <button type="button" class="btn" :disabled="loading" @click="load()">
          <RefreshCw :size="17" aria-hidden="true" /> Обновить
        </button>
        <button
          type="button"
          class="btn"
          :disabled="!report || !stats?.visits || loading"
          @click="report && downloadReport(report)"
        >
          <Download :size="17" aria-hidden="true" /> Скачать CSV
        </button>
      </div>
    </header>
    <div class="toolbar">
      <div role="group" aria-label="Период отчёта" class="presets">
        <button
          v-for="item in presets"
          :key="item.key"
          type="button"
          :aria-pressed="period === item.key"
          @click="load(item.key)"
        >
          {{ item.label }}
        </button>
        <button
          type="button"
          aria-label="Выбрать даты"
          :aria-expanded="calendar"
          :aria-pressed="period === 'range'"
          @click="toggleCalendar"
        >
          <CalendarDays :size="18" aria-hidden="true" /> Даты
        </button>
      </div>
      <span v-if="report">{{ dateRange(report.from, report.to) }}</span>
    </div>
    <form v-if="calendar" class="dates panel" @submit.prevent="applyDates">
      <label
        >С<input
          v-model="from"
          aria-label="С"
          type="date"
          class="field__input"
          required
          :min="oldest"
          :max="today"
      /></label>
      <label
        >По<input
          v-model="to"
          aria-label="По"
          type="date"
          class="field__input"
          required
          :min="oldest"
          :max="today"
      /></label>
      <button type="submit" class="btn btn--primary" :disabled="!valid">Применить</button>
      <button type="button" class="btn" @click="calendar = false">Отмена</button>
      <p>
        {{
          from && to && from > to
            ? 'Начальная дата должна быть раньше конечной или совпадать с ней.'
            : 'Можно выбрать любые даты за последние 90 дней.'
        }}
      </p>
    </form>
    <div v-if="failed" role="alert" class="panel error">
      {{
        report
          ? 'Не удалось обновить данные. Показан последний загруженный отчёт.'
          : 'Не удалось загрузить отчёт. Проверьте соединение.'
      }}
      <button type="button" class="btn" @click="load()">Повторить</button>
    </div>
    <template v-if="report && stats">
      <div class="summary panel" role="group" aria-label="Показатель на графике">
        <button
          v-for="key in metrics"
          :key="key"
          type="button"
          :aria-label="metricNames[key]"
          :aria-description="metricText(stats, key) + ' ' + changeText(key, report)"
          :aria-pressed="key === metric"
          :disabled="!stats.visits"
          @click="metric = key"
        >
          <span>{{ metricNames[key] }}</span>
          <strong>{{ metricText(stats, key) }}</strong>
          <small v-if="comparison" :title="'Ранее · ' + metricText(report.previous, key)">{{
            changeText(key, report)
          }}</small>
        </button>
      </div>
      <div v-if="!stats.visits" class="panel empty">
        <ChartNoAxesColumn :size="36" aria-hidden="true" />
        <h2>За этот период пока нет данных</h2>
        <p v-if="report.firstDay">
          Первые данные в отчёте за {{ dateRange(report.firstDay) }}. Выберите другой период.
        </p>
        <p v-else>
          Когда гости разрешат сбор статистики, здесь появятся просмотры, клики и переходы к записи.
          Визиты участников команды после входа исключены.
        </p>
      </div>
      <template v-else>
        <p class="comparison">
          <template v-if="comparison">Изменения относительно периода {{ comparison }}.</template>
          <template v-else-if="report.firstDay"
            >Первые данные за {{ dateRange(report.firstDay) }}. Для сравнения пока недостаточно
            данных.</template
          >
          <template v-if="report.to === today"> Сегодняшний день ещё не завершён.</template>
        </p>
        <div class="overview">
          <TrendChart class="panel" :series="report.trend" :metric="metric" />
          <section class="goals panel">
            <h2>Целевые действия</h2>
            <p>
              Визиты с целью — {{ count(stats.converted) }} из {{ count(stats.visits) }}. Уникальные
              посетители с целью — {{ count(stats.convertedVisitors) }}.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Действие</th>
                  <th>Клики</th>
                  <th>Визиты</th>
                  <th>Доля</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="goal in report.goals" :key="goal.action">
                  <th scope="row">
                    <button
                      type="button"
                      v-if="goal.clicks"
                      @click="details?.showClicks({ action: goal.action })"
                    >
                      {{ actionLabels[goal.action] }}
                    </button>
                    <template v-else>{{ actionLabels[goal.action] }}</template>
                  </th>
                  <td>{{ count(goal.clicks) }}</td>
                  <td>{{ count(goal.visits) }}</td>
                  <td>{{ formatRate(percent(goal.visits, stats.visits)) }}</td>
                </tr>
              </tbody>
            </table>
            <p>Нажатие на кнопку записи не подтверждает запись в салон.</p>
          </section>
        </div>
        <ReportDetails ref="details" :report="report" class="panel details" />
      </template>
      <details class="method">
        <summary>Как считаются показатели</summary>
        <p>
          Учитываем действия на открытых страницах после согласия гостя. Просмотры участников
          команды после входа и предпросмотр из админки исключены.
        </p>
        <p>
          Посетитель — отдельный браузер. Один человек с двух устройств может попасть в отчёт
          дважды. Перерыв в 30 минут начинает новый визит.
        </p>
        <p>
          Просмотр — открытие страницы. Клики — отслеживаемые нажатия и действия на сайте.
          Содержимое форм и запросы поиска не сохраняются.
        </p>
        <p>
          «К записи» показывает число визитов с нажатием на кнопку записи. Внешняя система не
          сообщает сайту об успешном бронировании. Нажатие на телефон тоже не подтверждает разговор.
        </p>
        <p>
          Конверсия — доля визитов, в которых гость хотя бы раз нажал на запись, телефон, почту,
          соцсеть или переход к маршруту в Картах. В общей конверсии такой визит считается один раз,
          даже если достигнуто несколько целей. Доля каждой цели считается от всех визитов.
        </p>
        <p>
          Посетитель или визит может попасть в несколько строк и точек графика. За весь период он
          учитывается один раз. Изменения считаются относительно предыдущего периода такой же длины.
          Для конверсии показана разница в процентных пунктах.
        </p>
      </details>
    </template>
  </div>
</template>

<style scoped>
.analytics {
  container-type: inline-size;
  --gap: clamp(0.85rem, 1.6vw, 1.3rem);
  display: grid;
  gap: var(--gap);
  grid-template-columns: minmax(0, 1fr);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.analytics :deep(h2) {
  font-size: 1.15rem;
  letter-spacing: -0.025em;
}
.page-head,
.actions,
.toolbar,
.dates,
.error,
.presets {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
}
.page-head,
.toolbar,
.error {
  justify-content: space-between;
}
.page-head {
  margin-bottom: 0;
}
.time,
.toolbar,
.dates,
.comparison,
.goals p,
.method p {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.time {
  min-height: 1.4em;
}
.presets {
  gap: 0.2rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 0.8rem;
  padding: 0.25rem;
}
.presets button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  color: var(--color-text-primary);
  padding: 0.55rem 0.9rem;
  min-height: 40px;
  font-weight: 600;
  border-radius: 0.55rem;
}
.presets button:hover,
.summary button:hover:enabled {
  background: var(--color-surface-2);
}
.presets button[aria-pressed='true'] {
  background: var(--accent);
  color: var(--on-accent);
}
.panel {
  border-radius: 1rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  min-width: 0;
  padding: clamp(1rem, 2cqi, 1.5rem);
}
.dates {
  align-items: end;
}
.dates label {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
}
.dates p {
  width: 100%;
}
.error {
  color: var(--color-danger);
}
.summary {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.25rem;
  padding: 0.3rem;
}
.summary button {
  display: grid;
  align-content: start;
  gap: 0.35rem;
  text-align: left;
  font-size: 0.9rem;
  padding: 0.85rem clamp(0.6rem, 1.2cqi, 1.25rem);
  color: var(--color-text-secondary);
  border-radius: 0.75rem;
}
.summary button:disabled {
  cursor: default;
}
.summary button[aria-pressed='true']:enabled {
  color: var(--color-link);
  background: var(--color-surface-3);
  box-shadow: inset 0 0 0 1px var(--color-link);
}
.summary strong {
  font-size: clamp(1.5rem, 2.65cqi, 2.15rem);
  letter-spacing: -0.04em;
  line-height: 1.12;
  color: var(--color-text-primary);
  font-weight: 720;
}
.summary small {
  font-size: 0.875rem;
}
.comparison {
  margin-top: -0.25rem;
}
.empty {
  padding: clamp(1.75rem, 5cqi, 4rem) 1rem;
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.65rem;
}
.empty svg {
  color: var(--color-link);
}
.empty p {
  max-width: 55ch;
  color: var(--color-text-secondary);
}
.overview {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(25rem, 1fr);
  gap: var(--gap);
}
.goals {
  display: grid;
  gap: 0.8rem;
}
.goals table {
  border-collapse: collapse;
  text-align: right;
  font-size: 0.94rem;
}
.goals thead th {
  font-size: 0.875rem;
  color: var(--color-text-muted);
  font-weight: 500;
}
.goals th,
.goals td {
  padding: 0.45rem 0 0.45rem 0.75rem;
  overflow-wrap: normal;
}
.goals th:first-child {
  text-align: left;
  padding-left: 0;
  overflow-wrap: anywhere;
}
.goals tbody tr {
  border-top: 1px solid var(--color-border);
}
.goals button {
  text-align: left;
  text-underline-offset: 0.22rem;
  text-decoration: underline;
  color: var(--color-link);
  font-weight: 650;
  padding: 0.35rem 0;
  margin: -0.35rem 0;
}
.details {
  padding-top: 0.45rem;
}
.method {
  padding: 0.5rem 0;
  max-width: 78ch;
}
.method summary {
  cursor: pointer;
  font-weight: 650;
  padding-block: 0.5rem;
}
.method p {
  margin-top: 0.6rem;
  line-height: 1.65;
}
@container (max-width:53rem) {
  .overview {
    grid-template-columns: minmax(0, 1fr);
  }
  .summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container (max-width:38rem) {
  .presets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    width: 100%;
  }
  .presets button {
    padding: 0.55rem 0.2rem;
    min-height: 44px;
  }
  .summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .actions {
    width: 100%;
  }
  .actions button,
  .dates button,
  .dates label {
    flex: 1;
  }
  .actions button {
    padding: 0.55rem;
  }
  .dates label {
    flex-basis: 100%;
  }
}
@container (max-width:27rem) {
  .goals th,
  .goals td {
    padding-left: 0.4rem;
  }
  .goals th:first-child {
    padding-left: 0;
  }
  .goals td,
  .goals th {
    font-size: 0.875rem;
  }
}
</style>
