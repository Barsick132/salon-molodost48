<script setup lang="ts">
/**
 * ImageUploader — preview + upload + clear.
 *
 * Stateless from the parent's POV: parent owns the URL string
 * (`modelValue`) and the actual upload logic. This component just
 * renders the preview, opens a file picker, and emits:
 *   - `pick`         (parent calls upload)
 *   - `clear`        (parent nulls modelValue)
 *   - `update:modelValue` (raw emit if you want a controlled preview)
 *
 * Default slot can render optional custom actions after the buttons.
 */
interface Props {
  label?: string
  modelValue?: string | null
  accept?: string
  uploading?: boolean
  /** Render a square preview (favicons, avatars). */
  square?: boolean
  emptyText?: string
}
withDefaults(defineProps<Props>(), {
  accept: 'image/*',
  uploading: false,
  square: false,
  emptyText: 'Изображение не загружено',
  modelValue: '',
})
const emit = defineEmits<{
  pick: []
  clear: []
  'update:modelValue': [value: string | null]
}>()
</script>

<template>
  <div class="image-uploader">
    <div v-if="label" class="image-uploader__label">{{ label }}</div>
    <div :class="['image-uploader__preview', { 'image-uploader__preview--sq': square }]">
      <img v-if="modelValue" :src="modelValue" alt="" />
      <span v-else class="image-uploader__placeholder">{{ emptyText }}</span>
    </div>
    <div class="image-uploader__actions">
      <button type="button" class="btn" :disabled="uploading" @click="emit('pick')">
        {{ uploading ? 'Загрузка…' : 'Загрузить' }}
      </button>
      <button v-if="modelValue" type="button" class="btn btn--ghost" @click="emit('clear')">
        Удалить
      </button>
      <slot />
    </div>
  </div>
</template>