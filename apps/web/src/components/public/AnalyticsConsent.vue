<script setup lang="ts">
import type { Choice } from '@/utils/measurement';

defineProps<{ choice?: Choice; google?: boolean }>();
defineEmits<{ choose: [value: Exclude<Choice, null>] }>();
</script>

<template>
  <aside aria-label="Аналитика сайта" class="consent">
    <div class="container">
      <div>
        <p>
          <strong v-if="google"
            >Можно учитывать просмотры и клики в статистике салона и Google Analytics?</strong
          >
          <strong v-else>Можно учитывать просмотры и клики для статистики салона?</strong>
        </p>
        <details>
          <summary>Какие данные мы сохраняем</summary>
          <p>
            С вашего разрешения сохраним в браузере случайный код на 180 дней, чтобы отличать
            повторные визиты. Учтём разделы сайта, нажатия на кнопки, источник перехода и тип
            устройства. Введённый текст и контакты в статистику не попадают.
          </p>
          <p v-if="google">
            Google Analytics получит сведения о посещениях и действиях на сайте и сохранит файлы
            cookie в этом браузере. Рекламная персонализация отключена.
          </p>
          <p>Чтобы изменить выбор, откройте «Настройки аналитики» внизу страницы.</p>
        </details>
        <p v-if="choice">Сейчас аналитика {{ choice === 'allow' ? 'включена' : 'выключена' }}.</p>
      </div>
      <div class="actions">
        <button type="button" @click="$emit('choose', 'deny')">Отклонить</button>
        <button type="button" @click="$emit('choose', 'allow')">Разрешить</button>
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
  padding-block: 0.65rem;
  gap: 0.6rem 1.7rem;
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
}
button {
  border: 1px solid var(--color-border-strong);
  font-weight: 650;
  min-height: 44px;
  padding: 0.55rem 1.25rem;
  border-radius: 2rem;
}
button:last-child {
  background: var(--accent);
  color: var(--on-accent);
  border-color: transparent;
}
button:hover {
  border-color: currentColor;
}
@media (max-width: 760px) {
  .container {
    display: block;
  }
  .actions {
    margin-top: 0.45rem;
  }
  button {
    flex: 1;
    padding-inline: 0.4rem;
  }
}
</style>
