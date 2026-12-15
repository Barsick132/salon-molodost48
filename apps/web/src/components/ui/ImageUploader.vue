<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{
    label?: string;
    modelValue?: string | null;
    accept?: string;
    uploading?: boolean;
    square?: boolean;
    emptyText?: string;
  }>(),
  {
    accept: 'image/jpeg,image/png,image/webp,image/svg+xml',
    emptyText: 'Изображение не загружено',
  },
);
const emit = defineEmits<{
  file: [value: File];
  clear: [];
}>();
const picker = ref<HTMLInputElement>();
const error = ref('');

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // Allow choosing the same file again after fixing it or retrying a failed upload.
  input.value = '';
  if (!file || props.uploading) return;
  if (!props.accept.split(',').includes(file.type)) {
    error.value =
      'Неподдерживаемый формат изображения. Выберите файл из списка разрешённых форматов.';
  } else if (!file.size || file.size > 12 * 1024 * 1024) {
    error.value = 'Выберите непустой файл размером до 12 МБ.';
  } else {
    error.value = '';
    emit('file', file);
  }
}
</script>

<template>
  <div class="image-uploader" role="group" :aria-label="label" :aria-busy="uploading">
    <div v-if="label" class="image-uploader__label">{{ label }}</div>
    <div :class="['image-uploader__preview', { 'image-uploader__preview--sq': square }]">
      <img v-if="modelValue" :src="modelValue" :alt="label || ''" />
      <span v-else class="image-uploader__placeholder">{{ emptyText }}</span>
    </div>
    <input
      ref="picker"
      type="file"
      hidden
      :accept="accept"
      :disabled="uploading"
      @change="selectFile"
    />
    <div class="image-uploader__actions">
      <button type="button" class="btn" :disabled="uploading" @click="picker?.click()">
        {{ uploading ? 'Загрузка…' : 'Загрузить' }}
      </button>
      <button
        v-if="modelValue"
        type="button"
        class="btn btn--ghost"
        :disabled="uploading"
        @click="
          error = '';
          emit('clear');
        "
      >
        Удалить
      </button>
      <slot />
    </div>
    <p class="field__hint">
      {{
        accept
          .split(',')
          .map((mime) => mime.split('/')[1]?.split('+')[0]?.toUpperCase())
          .join(', ')
      }}
      · до 12 МБ
    </p>
    <p v-if="error" role="alert" class="flash flash--error">{{ error }}</p>
  </div>
</template>
