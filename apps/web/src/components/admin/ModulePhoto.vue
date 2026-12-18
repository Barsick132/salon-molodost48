<script setup lang="ts">
import { ref } from 'vue';
import type { PhotoFocus } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { Field, ImageUploader } from '@/components/ui';

const props = defineProps<{ section: 'promotions' | 'vacancies'; label: string }>();
const imageUrl = defineModel<string>('imageUrl', { required: true });
const photoFocus = defineModel<PhotoFocus>('photoFocus', { required: true });
const alt = defineModel<string>('alt', { required: true });
const uploading = defineModel<boolean>('uploading', { required: true });
const uploadError = ref('');

const focusNames = {
  'left top': 'Сверху слева',
  'center top': 'Сверху',
  'right top': 'Сверху справа',
  'left center': 'Слева',
  center: 'По центру',
  'right center': 'Справа',
  'left bottom': 'Снизу слева',
  'center bottom': 'Снизу',
  'right bottom': 'Снизу справа',
} satisfies Record<PhotoFocus, string>;

function replace(url: string) {
  imageUrl.value = url;
  photoFocus.value = 'center';
  alt.value = '';
  uploadError.value = '';
}

async function upload(file: File) {
  if (uploading.value) return;
  uploading.value = true;
  uploadError.value = '';
  const body = new FormData();
  body.append('file', file);
  try {
    const { url } = await api<{ url: string }>('/admin/' + props.section + '/images', {
      method: 'POST',
      body,
    });
    replace(url);
  } catch (e) {
    uploadError.value =
      e instanceof ApiError ? e.message : 'Не удалось загрузить фотографию. Попробуйте ещё раз.';
  } finally {
    uploading.value = false;
  }
}
</script>

<template>
  <ImageUploader
    :label="label"
    :model-value="imageUrl.replace('/api/', '/api/admin/')"
    accept="image/jpeg,image/png,image/webp"
    :uploading="uploading"
    @file="upload"
    @clear="replace('')"
  />
  <p v-if="uploadError" role="alert" class="issue">{{ uploadError }}</p>
  <div v-if="imageUrl" class="crop">
    <div class="focus-grid" role="radiogroup" aria-label="Кадрирование фотографии">
      <label v-for="(name, key) in focusNames" :key="key" :title="name">
        <input v-model="photoFocus" type="radio" name="focus" :value="key" :aria-label="name" />
      </label>
    </div>
    <div>
      <strong>Кадрирование</strong>
      <p class="hint">Выберите часть фото, которая должна остаться в кадре при обрезке.</p>
    </div>
  </div>
  <Field
    v-if="imageUrl"
    label="Описание фотографии"
    hint="Коротко опишите изображение для экранных дикторов."
  >
    <input v-model="alt" class="field__input" aria-label="Описание фотографии" maxlength="200" />
  </Field>
</template>

<style scoped>
.issue {
  color: var(--color-danger);
}
.hint,
.issue {
  font-size: 0.89rem;
}
.hint {
  color: var(--color-text-secondary);
}
.field__input {
  min-height: 44px;
}
.crop {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.crop p {
  margin-top: 0.25rem;
}
.focus-grid {
  display: grid;
  grid-template-columns: repeat(3, 2.4rem);
  flex: none;
  background: var(--color-surface-2);
  border-radius: 0.6rem;
  border: 1px solid var(--color-border);
}
.focus-grid label {
  display: grid;
  place-items: center;
  cursor: pointer;
  aspect-ratio: 1;
}
.focus-grid input {
  appearance: none;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  background: var(--color-border-strong);
  cursor: pointer;
}
.focus-grid label:hover input,
.focus-grid input:checked {
  background: var(--color-link);
  box-shadow:
    0 0 0 4px var(--color-surface-2),
    0 0 0 6px var(--color-link);
}
</style>
