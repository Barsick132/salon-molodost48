<script setup lang="ts">
import { computed, ref } from 'vue';
import { contentIcons, contentIcon } from '@/utils/advantage-icons';
import ContentIcon from '@/components/ui/ContentIcon.vue';
import Field from '@/components/ui/Field.vue';

defineProps<{ maxlength: number }>();
const value = defineModel<string>({ required: true });
const typing = ref(false);
const custom = computed(() => typing.value || (!!value.value && !contentIcon(value.value)));

function selectIcon(event: Event) {
  const selected = (event.target as HTMLSelectElement).value;
  typing.value = selected === 'custom';
  value.value = typing.value ? '' : selected;
}
</script>

<template>
  <div class="icon-field">
    <Field label="Значок">
      <span class="icon-choice">
        <ContentIcon v-if="value" :name="value" :size="20" />
        <select class="field__input" :value="custom ? 'custom' : value" @change="selectIcon">
          <option value="">Без значка</option>
          <option v-for="item in contentIcons" :key="item.key" :value="item.key">
            {{ item.label }}
          </option>
          <option value="custom">Свой символ</option>
        </select>
      </span>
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
  gap: 0.6rem;
  align-content: start;
}
.icon-choice {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
}
.icon-choice select {
  min-width: 0;
  flex: 1;
}
.icon-choice > span {
  max-width: 2em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
