<script setup lang="ts">
import { ref, watch } from 'vue';
import { allowsGoogle, allowsSalon, type Choice } from '@/utils/measurement';

const props = defineProps<{ choice?: Choice; google?: boolean; preview?: boolean }>();
const emit = defineEmits<{ choose: [value: Exclude<Choice, null>]; settings: [] }>();
const salon = ref(false);
const googleAnalytics = ref(false);
watch(
  () => props.choice,
  (value) => {
    salon.value = allowsSalon(value ?? null);
    googleAnalytics.value = allowsGoogle(value ?? null);
  },
  { immediate: true },
);

function save() {
  if (!props.google) return emit('choose', 'allow');
  if (googleAnalytics.value) emit('choose', salon.value ? 'both' : 'google');
  else emit('choose', salon.value ? 'allow' : 'deny');
}
</script>

<template>
  <aside aria-label="Аналитика сайта" class="consent">
    <div class="container">
      <div class="copy">
        <p class="question">
          <strong v-if="google">Учитывать просмотры и нажатия?</strong>
          <strong v-else>Можно учитывать просмотры и клики для статистики салона?</strong>
        </p>
        <div v-if="google" class="options" role="group" aria-label="Выбор аналитики">
          <label><input v-model="salon" type="checkbox" />Статистика салона</label>
          <label><input v-model="googleAnalytics" type="checkbox" />Google Analytics 4</label>
        </div>
        <details>
          <summary>Какие данные?</summary>
          <p>
            Для статистики салона мы сохраним в браузере случайный код на 180 дней, чтобы отличать
            повторные визиты. Учтём разделы сайта, нажатия на кнопки, источник перехода и тип
            устройства. Введённый текст и контакты в статистику не попадают.
          </p>
          <p v-if="google">
            Если вы выберете Google Analytics 4, Google получит сведения о посещениях и действиях на
            сайте и сохранит файлы cookie в браузере. Рекламная персонализация отключена.
          </p>
          <p>Чтобы изменить выбор, откройте «Настройки аналитики» внизу страницы.</p>
          <p v-if="preview">В предпросмотре выбор сбросится при обновлении страницы.</p>
        </details>
        <span v-if="preview" class="preview-note">Предпросмотр · Без сбора данных</span>
        <p v-if="choice && !google">
          Сейчас аналитика {{ choice === 'allow' ? 'включена' : 'выключена' }}.
        </p>
      </div>
      <div class="actions">
        <button type="button" @click="emit('choose', 'deny')">
          {{ google ? 'Отклонить все' : 'Отклонить' }}
        </button>
        <button type="button" class="configure" aria-haspopup="dialog" @click="emit('settings')">
          Настроить аналитику
        </button>
        <button type="button" class="save" @click="save">
          {{ google ? 'Сохранить выбор' : 'Разрешить' }}
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.consent {
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  font-size: 0.9rem;
}
.container,
.actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.container {
  justify-content: space-between;
  padding-block: 0.75rem;
  gap: 0.6rem 1.7rem;
}
.copy {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 1.1rem;
  min-width: 0;
}
.question,
details[open] {
  flex-basis: 100%;
}
.preview-note {
  color: var(--color-text-muted);
  font-size: 0.8rem;
}
.options {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1.2rem;
}
.options label {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  gap: 0.55rem;
  cursor: pointer;
}
.options input {
  width: 1.15rem;
  height: 1.15rem;
  accent-color: var(--accent);
  cursor: pointer;
}
summary {
  cursor: pointer;
  color: var(--color-link);
  width: fit-content;
  padding-block: 0.1rem;
}
details p {
  margin: 0.4rem 0;
  max-width: 75ch;
}
.actions {
  flex: none;
  flex-wrap: wrap;
}
button {
  border: 1px solid var(--color-border-strong);
  font-weight: 650;
  min-height: 44px;
  padding: 0.55rem 1.25rem;
  border-radius: 2rem;
}
.configure {
  display: none;
}
.configure,
.save {
  background: var(--accent);
  color: var(--on-accent);
  border-color: transparent;
}
button:hover {
  border-color: currentColor;
}
@media (max-width: 840px) {
  .container {
    display: block;
  }
  .actions {
    margin-top: 0.45rem;
  }
  button {
    flex: 1 1 8rem;
    padding-inline: 0.4rem;
  }
}
/* Leave the cover and its controls clear. The dialog keeps the full form. */
@media (max-width: 840px), (max-height: 760px) {
  .consent-bar .container {
    padding-block: 0.5rem;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 1rem;
  }
  .consent-bar .copy > :not(.preview-note),
  .consent-bar .save {
    display: none;
  }
  .consent-bar .configure {
    display: block;
  }
  .consent-bar .actions {
    max-width: 100%;
    margin: 0;
  }
  .consent-bar button {
    flex: 1 1 auto;
  }
}
@media (max-width: 420px) {
  .consent {
    font-size: 0.875rem;
  }
  .copy,
  .options {
    column-gap: 0.75rem;
  }
  .options label {
    gap: 0.4rem;
  }
  .preview-note {
    font-size: 0.75rem;
  }
  .consent-bar .container {
    padding: 0.4rem 0.6rem;
  }
  .consent-bar button {
    font-size: 0.8125rem;
    padding-inline: 0.45rem;
  }
}
</style>
