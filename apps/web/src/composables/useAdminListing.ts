import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import type { Product, ProductOptions, Promotion, PromotionOptions } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import type { BlockBase } from '@/stores/blocks';
import { useSiteStore } from '@/stores/site';
import { orderedIdsAfterMove } from '@/utils/reorder';
import { useRowDrag } from './useRowDrag';

type Entries = { products: Product; promotions: Promotion };

// Both catalogues have independent revisions and a separately ordered homepage selection.
export function useAdminListing<K extends keyof Entries>(
  section: K,
  options: ProductOptions | PromotionOptions,
  matches: (row: Entries[K]) => boolean = () => true,
) {
  type Item = Entries[K];
  type Listing = { options: typeof options; items: Item[]; revision: number };
  const site = useSiteStore();
  const path = '/admin/' + section;
  // Replace the entire snapshot only after a successful, revision-checked write.
  const data = shallowRef<Listing>({ options, items: [], revision: 0 });
  const loading = ref(true);
  const failed = ref(false);
  const busy = ref(false);
  const error = ref('');
  const notice = ref('');
  const editor = shallowRef<'settings' | 'new' | Item>();
  const showArchived = ref(false);
  const selected = shallowRef(new Set<string>());
  const archivedCount = computed(() => data.value.items.filter((item) => item.archived).length);
  const visible = (item: Item) => (showArchived.value || !item.archived) && matches(item);
  const filtered = computed(() => data.value.items.filter(visible));
  const previousOrder = ref<string[]>();
  const drag = useRowDrag<Item>(move);

  watch(showArchived, () => {
    previousOrder.value = undefined;
    drag.endDrag();
  });

  async function load() {
    loading.value = true;
    failed.value = false;
    try {
      const [result, home] = await Promise.all([
        api<Listing>(path),
        api<{ blocks: BlockBase[] }>('/admin/blocks'),
      ]);
      data.value = result;
      selected.value = new Set(
        home.blocks.flatMap((block) =>
          (block.type === 'products' || block.type === 'promotions') && block.type === section
            ? block.payload.selection
            : [],
        ),
      );
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }
  onMounted(load);

  function edit(target: 'settings' | 'new' | Item) {
    notice.value = error.value = '';
    editor.value = target;
  }

  async function update(suffix: string, body: unknown, message: string, undo?: string[]) {
    if (busy.value) return;
    busy.value = true;
    error.value = notice.value = '';
    try {
      data.value = await api<Listing>(path + suffix, {
        method: suffix ? 'PUT' : 'POST',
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

  function save(details: Omit<Item, 'id'> | FormData) {
    const id = typeof editor.value === 'object' ? editor.value.id : '';
    const added = section === 'products' ? 'Товар добавлен' : 'Акция добавлена';
    return update(id ? '/' + id : '', details, id ? 'Изменения сохранены' : added);
  }

  function toggleArchive({ id, ...details }: Item) {
    const product = section === 'products';
    const restore = product ? 'Товар возвращён из архива' : 'Акция возвращена из архива';
    const archive = product ? 'Товар отправлен в архив' : 'Акция отправлена в архив';
    return update(
      '/' + id,
      { ...details, archived: !details.archived },
      details.archived ? restore : archive,
    );
  }

  function move(row: Item, destination: -1 | 1 | string) {
    const ids = orderedIdsAfterMove(data.value.items, row.id, destination, visible);
    if (ids)
      void update(
        '/order',
        { ids },
        'Порядок сохранён',
        data.value.items.map((item) => item.id),
      );
  }

  return {
    data,
    loading,
    failed,
    busy,
    error,
    notice,
    editor,
    showArchived,
    selected,
    archivedCount,
    filtered,
    previousOrder,
    load,
    edit,
    update,
    save,
    toggleArchive,
    move,
    ...drag,
  };
}
