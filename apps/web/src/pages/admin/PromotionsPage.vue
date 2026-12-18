<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useIntervalFn } from '@vueuse/core';
import {
  Archive,
  ArchiveRestore,
  BadgePercent,
  Eye,
  House,
  Pencil,
  Plus,
  Undo2,
} from '@lucide/vue';
import {
  MAX_PROMOTIONS,
  PromotionOptions,
  promotionStatus,
  promotionToday,
  type Promotions,
  type Promotion,
  type PromotionDetails,
} from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import OrderControls from '@/components/admin/OrderControls.vue';
import PromotionEditor from '@/components/admin/PromotionEditor.vue';
import { Btn, Flash } from '@/components/ui';
import type { BlockBase } from '@/stores/blocks';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import { useRowDrag } from '@/composables/useRowDrag';
import { promotionPeriod, promotionStatusLabel } from '@/utils/promotions';
import { orderedIdsAfterMove } from '@/utils/reorder';

type AdminPromotions = Promotions & { revision: number };
const site = useSiteStore();
const dialog = useDialog();
const data = ref<AdminPromotions>({ options: PromotionOptions.parse({}), items: [], revision: 0 });
const loading = ref(true);
const failed = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const editor = ref<'settings' | 'new' | Promotion>();
const showArchived = ref(false);
const today = ref(promotionToday());
useIntervalFn(() => {
  today.value = promotionToday();
}, 60_000);

const rows = computed(() =>
  data.value.items.map((item) => ({ item, status: promotionStatus(item, today.value) })),
);
const selected = ref(new Set<string>());
const archivedCount = computed(
  () => rows.value.filter(({ status }) => status === 'archived').length,
);
const activeCount = computed(() => rows.value.filter(({ status }) => status === 'active').length);
const published = computed(() => data.value.options.enabled && activeCount.value > 0);
const visible = (item: Promotion) => showArchived.value || !item.archived;
const filtered = computed(() => rows.value.filter(({ item }) => visible(item)));
const previousOrder = ref<string[]>();
const { startDrag, dragOver, dropOn, endDrag, dragClasses } = useRowDrag<Promotion>(move);

watch(showArchived, () => {
  previousOrder.value = undefined;
  endDrag();
});

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    const [promotions, home] = await Promise.all([
      api<AdminPromotions>('/admin/promotions'),
      api<{ blocks: BlockBase[] }>('/admin/blocks'),
    ]);
    data.value = promotions;
    selected.value = new Set(
      home.blocks.flatMap((b) => (b.type === 'promotions' ? b.payload.selection : [])),
    );
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function edit(target: 'settings' | 'new' | Promotion) {
  notice.value = error.value = '';
  editor.value = target;
}

async function update(path: string, body: unknown, message: string, undo?: string[]) {
  if (busy.value) return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    data.value = await api<AdminPromotions>('/admin/promotions' + path, {
      method: path ? 'PUT' : 'POST',
      body,
      headers: { 'If-Match': String(data.value.revision) },
    });
    today.value = promotionToday();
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
      title: 'Включить акции?',
      message:
        'В меню появится ссылка на все действующие акции. На главной будут видны только выбранные предложения, если их блок включён.',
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

function save(details: PromotionDetails | FormData) {
  const id = typeof editor.value === 'object' ? editor.value.id : '';
  return update(id ? '/' + id : '', details, id ? 'Изменения сохранены' : 'Акция добавлена');
}

function toggleArchive({ id, ...details }: Promotion) {
  return update(
    '/' + id,
    { ...details, archived: !details.archived },
    details.archived ? 'Акция возвращена из архива' : 'Акция отправлена в архив',
  );
}

function move(row: Promotion, destination: -1 | 1 | string) {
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
  <div class="promotions module-list">
    <div v-if="loading" role="status">Загружаем акции…</div>
    <div v-else-if="failed" role="alert">
      Не удалось загрузить акции. <Btn @click="load">Повторить</Btn>
    </div>
    <template v-else>
      <ModuleHeader
        label="Предложения салона"
        :title="data.options.title"
        :enabled="data.options.enabled"
        :busy="busy"
        @configure="edit('settings')"
        @toggle="switchModule"
      >
        <template #status>
          {{ published ? 'Акции доступны в меню сайта' : 'Раздел скрыт от посетителей' }}
        </template>
        <template v-if="published">
          В разделе видны все действующие акции. В блоке на главной можно выбрать, какие из них
          выделить.
        </template>
        <template v-else-if="!data.options.enabled">
          Подготовьте предложения и включите модуль. Акции появятся на сайте в указанные даты.
        </template>
        <template v-else>
          Ссылка в меню появится автоматически, когда начнёт действовать хотя бы одна акция.
        </template>
        <template #links>
          <RouterLink v-if="published" class="btn" to="/promotions" target="_blank">
            <Eye :size="17" aria-hidden="true" /> Открыть раздел
          </RouterLink>
          <RouterLink class="btn" to="/admin/blocks?edit=promotions">
            <House :size="17" aria-hidden="true" /> Блок на главной
          </RouterLink>
        </template>
      </ModuleHeader>
      <div v-if="error && !editor" role="alert" class="flash flash--error">{{ error }}</div>
      <Flash v-if="notice" type="ok">{{ notice }}</Flash>
      <div v-if="data.items.length" class="tools">
        <Btn
          variant="primary"
          :disabled="busy || data.items.length >= MAX_PROMOTIONS"
          @click="edit('new')"
        >
          <Plus :size="18" aria-hidden="true" /> Добавить акцию
        </Btn>
        <Btn
          v-if="previousOrder"
          :disabled="busy"
          @click="update('/order', { ids: previousOrder }, 'Порядок восстановлен')"
        >
          <Undo2 :size="16" aria-hidden="true" /> Отменить перенос
        </Btn>
        <span class="count">Действуют сегодня · {{ activeCount }}</span>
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
      <p v-if="data.items.length >= MAX_PROMOTIONS">
        Достигнут лимит в {{ MAX_PROMOTIONS }} акций. Можно обновить завершённую акцию или вернуть
        акцию из архива.
      </p>
      <section v-if="!data.items.length" class="empty">
        <BadgePercent :size="36" aria-hidden="true" />
        <h2>Чем порадуем гостей?</h2>
        <p>
          Добавьте первую акцию, укажите сроки и условия. Выбрать предложения для главной можно в
          редакторе блока.
        </p>
        <Btn variant="primary" :disabled="busy" @click="edit('new')">
          <Plus :size="18" aria-hidden="true" /> Добавить акцию
        </Btn>
      </section>
      <p v-else-if="!filtered.length">
        Все акции в архиве. Включите «Показать архивные», чтобы их увидеть.
      </p>
      <div v-else class="list">
        <article
          v-for="({ item, status }, index) in filtered"
          :key="item.id"
          class="promotion-row module-row"
          :class="[dragClasses(item), status]"
          @dragover="dragOver($event, item)"
          @drop.prevent="dropOn(item)"
        >
          <OrderControls
            handle-title="Перетащить акцию"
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
            <BadgePercent v-else :size="25" aria-hidden="true" />
          </div>
          <div class="summary">
            <div class="meta">
              <strong>{{ promotionStatusLabel[status] }}</strong>
              <span v-if="selected.has(item.id)"
                ><House :size="15" aria-hidden="true" /> Выбрана для главной</span
              >
            </div>
            <h2>
              <RouterLink
                v-if="published && status === 'active'"
                :to="'/promotions/' + item.id"
                target="_blank"
                title="Открыть акцию на сайте"
              >
                {{ item.title }}
                <Eye :size="17" aria-hidden="true" />
              </RouterLink>
              <template v-else>{{ item.title }}</template>
            </h2>
            <p>
              {{
                [item.badge, promotionPeriod(item) || 'Без ограничения срока']
                  .filter(Boolean)
                  .join(' · ')
              }}
            </p>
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
      <PromotionEditor
        v-if="editor"
        :editing="editor"
        :options="data.options"
        :today="today"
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
.meta {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.85rem;
  margin-bottom: 0.35rem;
}
.meta span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.active .meta strong {
  color: var(--color-success);
}
.scheduled .meta strong {
  color: var(--color-link);
}
.expired .photo {
  filter: grayscale(1);
}
</style>
