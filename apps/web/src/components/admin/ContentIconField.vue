<script setup lang="ts">
import { CircleOff, Type } from '@lucide/vue';
import { computed, ref } from 'vue';
import { contentIcons, contentIcon } from '@/utils/advantage-icons';
import Field from '@/components/ui/Field.vue';
import Lookup from '@/components/ui/Lookup.vue';

defineProps<{ maxlength: number }>();
const value = defineModel<string>({ required: true });
const options = [
  { key: '', label: 'Без значка', icon: CircleOff },
  ...contentIcons,
  { key: 'custom', label: 'Свой символ', icon: Type },
];
const typing = ref(false);
const custom = computed(() => typing.value || (!!value.value && !contentIcon(value.value)));

function selectIcon(selected: string) {
  if (selected === 'custom' && custom.value) return;
  typing.value = selected === 'custom';
  value.value = typing.value ? '' : selected;
}
</script>

<template>
  <div class="icon-field">
    <Field label="Значок" as="div">
      <Lookup
        label="Значок"
        :model-value="custom ? 'custom' : value"
        :options="options"
        @update:model-value="selectIcon"
      />
    </Field>
    <Field v-if="custom" label="Свой символ">
      <input v-model.trim="value" :maxlength="maxlength" class="field__input" />
    </Field>
  </div>
</template>

<style scoped>
.icon-field {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.6rem;
  align-content: start;
}
</style>
