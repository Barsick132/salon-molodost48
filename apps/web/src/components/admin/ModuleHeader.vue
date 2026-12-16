<script setup lang="ts">
defineProps<{
  label: string;
  title: string;
  enabled: boolean;
  busy: boolean;
}>();
defineEmits<{ configure: []; toggle: [] }>();
</script>

<template>
  <div class="module-header">
    <header class="page-head">
      <div>
        <p class="label">{{ label }}</p>
        <h1>{{ title }}</h1>
      </div>
      <div class="actions">
        <button type="button" class="btn" :disabled="busy" @click="$emit('configure')">
          Настроить модуль
        </button>
        <button
          type="button"
          role="switch"
          :aria-checked="enabled"
          aria-label="Включить модуль"
          class="switch"
          :disabled="busy"
          @click="$emit('toggle')"
        >
          <span></span>{{ enabled ? 'Включён' : 'Выключен' }}
        </button>
      </div>
    </header>
    <div class="module">
      <div role="status">
        <strong><slot name="status" /></strong>
        <p><slot /></p>
      </div>
      <div class="actions"><slot name="links" /></div>
    </div>
  </div>
</template>

<style scoped>
.module-header {
  overflow-wrap: anywhere;
}
.page-head,
.module,
.actions,
.switch {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.page-head,
.module {
  justify-content: space-between;
  gap: 1rem;
}
.page-head {
  margin-bottom: 1.3rem;
}
.label {
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--accent);
}
.module {
  padding: 1.15rem 1.35rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 1rem;
}
.module p {
  margin-top: 0.3rem;
  max-width: 50ch;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.switch {
  min-height: 44px;
  min-width: 8.7rem;
  font-size: 0.93rem;
  font-weight: 650;
  padding: 0 0.4rem;
  flex-wrap: nowrap;
}
.switch span {
  width: 44px;
  height: 26px;
  display: flex;
  padding: 3px;
  background: var(--color-border-strong);
  border-radius: 2rem;
}
.switch span::after {
  content: '';
  background: var(--on-accent);
  border-radius: 100%;
  width: 20px;
  transition: transform 0.2s;
}
.switch[aria-checked='true'] span {
  background: var(--accent);
}
.switch[aria-checked='true'] span::after {
  transform: translateX(18px);
}
@media (max-width: 550px) {
  .actions {
    width: 100%;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .actions :deep(.btn) {
    padding: 0.4rem 0.65rem;
  }
  .module {
    padding: 1rem;
  }
  .module :deep(.btn) {
    flex-grow: 1;
  }
  .switch {
    gap: 0.4rem;
    padding: 0;
    min-width: 7.75rem;
    flex-shrink: 0;
  }
  .page-head .actions {
    flex-wrap: nowrap;
  }
  .page-head .btn {
    padding-inline: 0.4rem;
    white-space: normal;
  }
}
</style>
