<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Archive, ArchiveRestore, Eye, BriefcaseBusiness, Pencil, Plus, Undo2 } from '@lucide/vue';
import {
  MAX_VACANCIES,
  VacancyOptions,
  type Vacancies,
  type Vacancy,
  type VacancyDetails,
} from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import OrderControls from '@/components/admin/OrderControls.vue';
import VacancyEditor from '@/components/admin/VacancyEditor.vue';
import { Btn, Flash } from '@/components/ui';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import { useRowDrag } from '@/composables/useRowDrag';
import { orderedIdsAfterMove } from '@/utils/reorder';

type AdminVacancies = Vacancies & { revision: number };
const site = useSiteStore();
const dialog = useDialog();
const data = ref<AdminVacancies>({ options: VacancyOptions.parse({}), items: [], revision: 0 });
const loading = ref(true);
const failed = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const editor = ref<'settings' | 'new' | Vacancy>();
const showArchived = ref(false);
const archivedCount = computed(() => data.value.items.filter((item) => item.archived).length);
const activeCount = computed(() => data.value.items.length - archivedCount.value);
const published = computed(() => data.value.options.enabled && activeCount.value > 0);
const visible = (item: Vacancy) => showArchived.value || !item.archived;
const filtered = computed(() => data.value.items.filter(visible));
const previousOrder = ref<string[]>();
const { startDrag, dragOver, dropOn, endDrag, dragClasses } = useRowDrag<Vacancy>(move);

watch(showArchived, () => {
  previousOrder.value = undefined;
  endDrag();
});

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    data.value = await api<AdminVacancies>('/admin/vacancies');
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function edit(target: 'settings' | 'new' | Vacancy) {
  notice.value = error.value = '';
  editor.value = target;
}

async function update(path: string, body: unknown, message: string, undo?: string[]) {
  if (busy.value) return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    data.value = await api<AdminVacancies>('/admin/vacancies' + path, {
      method: path ? 'PUT' : 'POST',
      body,
      headers: { 'If-Match': String(data.value.revision) },
    });
    previousOrder.value = undo;
    notice.value = message;
    editor.value = undefined;
    await site.fetch(true);
  } catch (e) {
    error.value =
      e instanceof ApiError ? e.message : 'Не удалось сохранить изменения. Проверьте соединение.';
  } finally {
    busy.value = false;
  }
}

async function switchModule() {
  const enabled = !data.value.options.enabled;
  if (
    enabled &&
    activeCount.value &&
    !(await dialog.confirm({
      title: 'Включить вакансии?',
      message: 'В меню появится ссылка на раздел. Посетители увидят все вакансии, кроме архивных.',
      confirmLabel: 'Включить',
    }))
  )
    return;
  await update(
    '/options',
    { ...data.value.options, enabled },
    enabled ? 'Модуль включён' : 'Модуль выключен',
  );
}

function save(details: VacancyDetails | FormData) {
  const id = typeof editor.value === 'object' ? editor.value.id : '';
  return update(id ? '/' + id : '', details, id ? 'Изменения сохранены' : 'Вакансия добавлена');
}

function toggleArchive({ id, ...details }: Vacancy) {
  return update(
    '/' + id,
    { ...details, archived: !details.archived },
    details.archived ? 'Вакансия возвращена из архива' : 'Вакансия отправлена в архив',
  );
}

function move(row: Vacancy, destination: -1 | 1 | string) {
  const ids = orderedIdsAfterMove(data.value.items, row.id, destination, visible);
  if (ids)
    void update(
      '/order',
      { ids },
      'Порядок сохранён',
      data.value.items.map((item) => item.id),
    );
}
</script>

<template>
  <div class="vacancies module-list">
    <div v-if="loading" role="status">Загружаем вакансии…</div>
    <div v-else-if="failed" role="alert">
      Не удалось загрузить вакансии. <Btn @click="load">Повторить</Btn>
    </div>
    <template v-else>
      <ModuleHeader
        label="Команда"
        :title="data.options.title"
        :enabled="data.options.enabled"
        :busy="busy"
        @configure="edit('settings')"
        @toggle="switchModule"
      >
        <template #status>
          {{ published ? 'Вакансии доступны в меню сайта' : 'Раздел скрыт от посетителей' }}
        </template>
        <template v-if="published"
          >Новые вакансии появляются на сайте сразу после сохранения.</template
        >
        <template v-else-if="!data.options.enabled"
          >Подготовьте вакансии и включите модуль, когда будете готовы принимать отклики.</template
        >
        <template v-else
          >Добавьте вакансию{{ archivedCount ? ' или верните её из архива' : '' }}, чтобы раздел
          появился в меню.</template
        >
        <template v-if="published" #links>
          <RouterLink class="btn" to="/vacancies" target="_blank"
            >Открыть раздел <Eye :size="17" aria-hidden="true"
          /></RouterLink>
        </template>
      </ModuleHeader>
      <div v-if="error && !editor" role="alert" class="flash flash--error">{{ error }}</div>
      <Flash v-if="notice" type="ok">{{ notice }}</Flash>
      <div v-if="data.items.length" class="tools">
        <Btn
          variant="primary"
          :disabled="busy || data.items.length >= MAX_VACANCIES"
          @click="edit('new')"
        >
          <Plus :size="18" aria-hidden="true" /> Добавить вакансию
        </Btn>
        <Btn
          v-if="previousOrder"
          :disabled="busy"
          @click="update('/order', { ids: previousOrder }, 'Порядок восстановлен')"
        >
          <Undo2 :size="16" aria-hidden="true" /> Отменить перенос
        </Btn>
        <span class="count">Активные {{ activeCount }}</span>
        <label class="archive-filter">
          <input
            type="checkbox"
            aria-label="Показать архивные"
            v-model="showArchived"
            :disabled="busy"
          />
          Показать архивные <span>{{ archivedCount }}</span>
        </label>
      </div>
      <p v-if="data.items.length >= MAX_VACANCIES">
        Достигнут лимит в {{ MAX_VACANCIES }} вакансий. Можно обновить и вернуть вакансию из архива.
      </p>
      <section v-if="!data.items.length" class="empty">
        <BriefcaseBusiness :size="35" aria-hidden="true" />
        <h2>Кого вы ищете в команду?</h2>
        <p>
          Расскажите о работе в салоне, укажите график и условия. Перед сохранением можно
          посмотреть, как вакансия будет выглядеть на сайте.
        </p>
        <Btn variant="primary" :disabled="busy" @click="edit('new')">
          <Plus :size="18" aria-hidden="true" /> Добавить вакансию
        </Btn>
      </section>
      <p v-else-if="!filtered.length">
        Все вакансии в архиве. Включите «Показать архивные», чтобы их увидеть.
      </p>
      <div v-else class="list">
        <article
          v-for="(item, index) in filtered"
          :key="item.id"
          class="vacancy-row module-row"
          :class="[dragClasses(item), { archived: item.archived }]"
          @dragover="dragOver($event, item)"
          @drop.prevent="dropOn(item)"
        >
          <OrderControls
            handle-title="Перетащить вакансию"
            :name="item.title"
            :disabled="busy"
            :first="index === 0"
            :last="index === filtered.length - 1"
            @move="move(item, $event)"
            @dragstart="startDrag($event, item)"
            @dragend="endDrag"
          />
          <div class="photo">
            <img
              v-if="item.imageUrl"
              :src="item.imageUrl.replace('/api/', '/api/admin/')"
              :style="{ objectPosition: item.photoFocus }"
              alt=""
              loading="lazy"
              draggable="false"
            />
            <BriefcaseBusiness v-else :size="25" aria-hidden="true" />
          </div>
          <div class="summary">
            <small v-if="item.archived">В архиве</small>
            <h2>
              <RouterLink
                v-if="published && !item.archived"
                :to="'/vacancies/' + item.id"
                target="_blank"
                title="Открыть вакансию на сайте"
              >
                {{ item.title }}
                <Eye :size="17" aria-hidden="true" />
              </RouterLink>
              <template v-else>{{ item.title }}</template>
            </h2>
            <p v-if="item.salary || item.schedule || item.experience">
              {{ [item.salary, item.schedule, item.experience].filter(Boolean).join(' · ') }}
            </p>
            <p v-else>{{ item.description }}</p>
          </div>
          <div class="actions">
            <Btn :disabled="busy" @click="edit(item)"
              ><Pencil :size="16" aria-hidden="true" /> Редактировать</Btn
            >
            <Btn
              :disabled="busy"
              :variant="item.archived ? 'primary' : 'default'"
              @click="toggleArchive(item)"
            >
              <component
                :is="item.archived ? ArchiveRestore : Archive"
                :size="16"
                aria-hidden="true"
              />
              {{ item.archived ? 'Вернуть из архива' : 'Отправить в архив' }}
            </Btn>
          </div>
        </article>
      </div>
      <VacancyEditor
        v-if="editor"
        :editing="editor"
        :options="data.options"
        :busy="busy"
        :error="error"
        @close="
          editor = undefined;
          error = '';
        "
        @save="save"
        @configure="update('/options', $event, 'Настройки сохранены')"
      />
    </template>
  </div>
</template>

<style scoped src="./module-list.css"></style>

<style scoped>
.summary p {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.archived small {
  color: var(--color-text-muted);
  display: block;
  margin-bottom: 0.25rem;
}
</style>
