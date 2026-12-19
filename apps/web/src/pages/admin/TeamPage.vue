<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import {
  Ban,
  Crown,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  UserRoundCog,
} from '@lucide/vue';
import {
  teamRoleLabels,
  type TeamOverview,
  type TeamInvite,
  type TeamMember,
  type MemberRole,
  type InviteResult,
} from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { Btn, Flash } from '@/components/ui';
import { useDialog } from '@/composables/useDialog';
import { stamp } from '@/components/admin/team/time';
import TeamDialog from '@/components/admin/team/TeamDialog.vue';

const dialog = useDialog();
const team = shallowRef<TeamOverview>();
const canInvite = computed(() => !!team.value && team.value.canInvite !== false);
const tabs = {
  active: 'Активные',
  invitations: 'Приглашения',
  blocked: 'Заблокированные',
  audit: 'Журнал действий',
};
const inviteStatus = {
  pending: 'Ожидает ответа',
  expired: 'Срок истёк',
  revoked: 'Отозвано',
  accepted: 'Принято',
};
const selected = ref<keyof typeof tabs>('active');
const members = computed(
  () => team.value?.members.filter((m) => m.isActive === (selected.value === 'active')) ?? [],
);
const now = ref(Date.now());
const invitations = computed(
  () =>
    team.value?.invitations.map((invite) =>
      invite.status === 'pending' && Date.parse(invite.expiresAt) <= now.value
        ? { ...invite, status: 'expired' as const }
        : invite,
    ) ?? [],
);
const pending = computed(() => invitations.value.filter((i) => i.status === 'pending').length);
const editing = shallowRef<TeamMember | 'new'>();
const result = shallowRef<InviteResult>();
const busy = ref(false);
const loading = ref(false);
const disabled = computed(() => busy.value || loading.value);
const error = ref('');
const notice = ref('');
const lifetime = new AbortController();
let timer: number;

function initials(member: TeamMember) {
  const parts = (member.displayName || member.email).trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((word) => word.slice(0, 1))
    .join('')
    .toUpperCase();
}
function message(e: unknown) {
  return e instanceof ApiError
    ? e.message
    : 'Проверьте подключение к интернету и обновите список команды.';
}
function openEditor(target: TeamMember | 'new') {
  error.value = notice.value = '';
  editing.value = target;
}
function closeEditor() {
  editing.value = undefined;
  result.value = undefined;
  if (team.value) error.value = '';
}
async function load() {
  if (loading.value || lifetime.signal.aborted) return;
  loading.value = true;
  error.value = '';
  try {
    team.value = await api<TeamOverview>('/admin/team', {
      cache: 'no-store',
      signal: lifetime.signal,
    });
    now.value = Date.now();
  } catch (e) {
    team.value = undefined;
    error.value = message(e);
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  void load();
  timer = window.setInterval(() => (now.value = Date.now()), 30000);
});
onBeforeUnmount(() => {
  window.clearInterval(timer);
  lifetime.abort();
});
async function change(
  path: string,
  method: 'POST' | 'DELETE' | 'PATCH',
  body: unknown,
  success?: string,
) {
  if (disabled.value || lifetime.signal.aborted) return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    const response = await api<InviteResult | undefined>('/admin/team/' + path, {
      method,
      body,
      signal: lifetime.signal,
    });
    if (lifetime.signal.aborted) return;
    editing.value = undefined;
    if (success) notice.value = success;
    else if (response) {
      selected.value = 'invitations';
      result.value = response;
    }
    await load();
  } catch (e) {
    error.value = message(e);
  } finally {
    busy.value = false;
  }
}
async function rotate(invite: TeamInvite) {
  const send = team.value?.delivery === 'resend';
  if (
    await dialog.confirm({
      title: send ? 'Отправить приглашение повторно?' : 'Создать новую ссылку?',
      message:
        'Старая ссылка для ' +
        invite.email +
        ' перестанет работать. Срок действия начнётся заново.',
      confirmLabel: send ? 'Отправить' : 'Создать ссылку',
    })
  )
    await change('invites/' + encodeURIComponent(invite.id) + '/resend', 'POST', undefined);
}
async function revoke(invite: TeamInvite) {
  if (
    await dialog.confirmDanger({
      title: 'Отозвать приглашение?',
      message: 'Ссылка для ' + invite.email + ' перестанет работать.',
      confirmLabel: 'Отозвать',
    })
  )
    await change(
      'invites/' + encodeURIComponent(invite.id),
      'DELETE',
      undefined,
      'Приглашение отозвано.',
    );
}
function updateRole(member: TeamMember, role: MemberRole) {
  return change('members/' + encodeURIComponent(member.id), 'PATCH', { role }, 'Роль изменена.');
}
async function toggle(member: TeamMember) {
  const block = member.isActive;
  if (
    await dialog.confirm({
      title: block ? 'Заблокировать сотрудника?' : 'Вернуть доступ?',
      message: block
        ? member.email + ' потеряет доступ к админке, в том числе в открытых вкладках.'
        : member.email + ' получит доступ с ролью «' + teamRoleLabels[member.role] + '».',
      confirmLabel: block ? 'Заблокировать' : 'Вернуть доступ',
      variant: block ? 'danger' : 'default',
    })
  )
    await change(
      'members/' + encodeURIComponent(member.id),
      'PATCH',
      { isActive: !block },
      block ? 'Доступ закрыт. Сотрудник в разделе «Заблокированные».' : 'Доступ восстановлен.',
    );
}
</script>

<template>
  <div class="team">
    <header class="page-head">
      <div>
        <h1>Команда</h1>
        <p class="page-sub">Только владелец управляет доступом и видит журнал действий.</p>
      </div>
      <div class="actions">
        <Btn
          aria-label="Обновить список"
          title="Обновить список"
          :disabled="disabled"
          @click="
            notice = '';
            load();
          "
        >
          <RefreshCw :size="17" aria-hidden="true" />
        </Btn>
        <Btn v-if="canInvite" variant="primary" :disabled="disabled" @click="openEditor('new')">
          <UserPlus :size="18" aria-hidden="true" /> Пригласить сотрудника
        </Btn>
      </div>
    </header>
    <Flash v-if="error && !editing" type="error">{{ error }}</Flash>
    <Flash v-if="notice" type="ok">{{ notice }}</Flash>
    <p v-if="loading && !team" role="status">Загружаем команду…</p>
    <template v-if="team">
      <p v-if="!canInvite" class="page-sub">
        Чтобы пригласить сотрудника или обновить ссылку, откройте админку по HTTPS и войдите через
        Google.
      </p>
      <div class="filter" role="group" aria-label="Раздел команды">
        <button
          v-for="(label, key) in tabs"
          :key="key"
          type="button"
          :aria-pressed="selected === key"
          @click="
            selected = key;
            notice = '';
          "
        >
          {{ label }} <span v-if="key === 'invitations' && pending">{{ pending }}</span>
        </button>
      </div>
      <section class="roster" :aria-label="tabs[selected]" :aria-busy="disabled">
        <template v-if="selected === 'audit'">
          <p class="empty" v-if="!team.audit.length">Пока нет записей в журнале.</p>
          <article v-for="record in team.audit" :key="record.id" class="event">
            <div>
              <h2>{{ record.description }}</h2>
              <p>{{ record.actor }}</p>
            </div>
            <time :datetime="record.createdAt">{{ stamp(record.createdAt) }}</time>
          </article>
        </template>
        <template v-else-if="selected === 'invitations'">
          <p class="empty" v-if="!invitations.length">
            Приглашений пока нет.
            <template v-if="canInvite"
              >Нажмите «Пригласить сотрудника», чтобы добавить коллегу.</template
            >
          </p>
          <article v-for="invite in invitations" :key="invite.id" class="row">
            <div class="identity">
              <span class="avatar" aria-hidden="true"><Mail :size="19" /></span>
              <div>
                <h2>{{ invite.email }}</h2>
                <p>{{ teamRoleLabels[invite.role] }}</p>
              </div>
            </div>
            <div>
              <strong :class="{ positive: invite.status === 'accepted' }">{{
                inviteStatus[invite.status]
              }}</strong>
              <p v-if="invite.status === 'pending'">До {{ stamp(invite.expiresAt) }}</p>
              <p v-else>Создано {{ stamp(invite.createdAt) }}</p>
            </div>
            <div class="actions" v-if="invite.status === 'pending' || invite.status === 'expired'">
              <Btn v-if="canInvite" :disabled="disabled" @click="rotate(invite)">
                <RotateCcw :size="16" aria-hidden="true" />
                {{ team.delivery === 'resend' ? 'Отправить снова' : 'Новая ссылка' }}
              </Btn>
              <Btn
                v-if="invite.status === 'pending'"
                variant="ghost"
                class="danger"
                :disabled="disabled"
                @click="revoke(invite)"
              >
                Отозвать
              </Btn>
            </div>
          </article>
        </template>
        <template v-else>
          <p class="empty" v-if="!members.length">Нет заблокированных сотрудников.</p>
          <article v-for="member in members" :key="member.id" class="row">
            <div class="identity">
              <span class="avatar" aria-hidden="true">{{ initials(member) }}</span>
              <div>
                <h2>{{ member.displayName || member.email }}</h2>
                <p v-if="member.displayName && member.displayName !== member.email">
                  {{ member.email }}
                </p>
              </div>
            </div>
            <div>
              <strong>
                <Crown v-if="member.role === 'owner'" :size="16" class="crown" aria-hidden="true" />
                {{ teamRoleLabels[member.role] }}
              </strong>
              <p v-if="member.role === 'owner'" class="positive">Ваша учётная запись</p>
              <p v-else-if="member.lastLoginAt">Вход {{ stamp(member.lastLoginAt) }}</p>
              <p v-else>Входов пока нет</p>
            </div>
            <div v-if="member.role !== 'owner'" class="actions">
              <Btn :disabled="disabled" @click="openEditor(member)">
                <UserRoundCog :size="16" aria-hidden="true" /> Изменить роль
              </Btn>
              <Btn
                :disabled="disabled"
                variant="ghost"
                :class="{ danger: member.isActive }"
                @click="toggle(member)"
              >
                <Ban v-if="member.isActive" :size="16" aria-hidden="true" />
                <ShieldCheck v-else :size="16" aria-hidden="true" />
                {{ member.isActive ? 'Заблокировать' : 'Вернуть доступ' }}
              </Btn>
            </div>
          </article>
        </template>
      </section>
      <p v-if="selected !== 'active' || members.length > 1" class="time">
        <template v-if="selected === 'audit' && team.audit.length === 100"
          >Последние 100 действий · </template
        >Указано время Липецка
      </p>
    </template>
    <TeamDialog
      v-if="editing || result"
      :member="editing === 'new' ? undefined : editing"
      :result="result"
      :delivery="team?.delivery ?? 'manual'"
      :login="team?.login ?? 'sites'"
      :busy="busy"
      :error="error"
      @close="closeEditor"
      @create="change('invites', 'POST', $event)"
      @update="updateRole"
    />
  </div>
</template>

<style scoped>
.team {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  overflow-wrap: anywhere;
  container-type: inline-size;
}
.page-head,
.actions,
.identity,
.filter,
.event {
  display: flex;
  gap: 0.55rem;
  align-items: center;
}
.page-head,
.event {
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}
.actions,
.filter {
  flex-wrap: wrap;
}
.actions .btn {
  padding-inline: 0.8rem;
}
.actions .btn[aria-label] {
  width: 44px;
}
.flash {
  margin: 0;
}
.filter {
  width: fit-content;
  padding: 0.25rem;
  gap: 0.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
}
.filter button {
  min-height: 42px;
  padding: 0.4rem 0.95rem;
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  font-size: 0.875rem;
  font-weight: 600;
}
.filter button:hover {
  background: var(--color-surface-2);
}
.filter button[aria-pressed='true'] {
  background: var(--color-accent);
  color: var(--on-accent);
}
.filter span {
  background: color-mix(in srgb, currentColor 12%, transparent);
  padding: 0.1rem 0.4rem;
  border-radius: 1rem;
  font-variant-numeric: tabular-nums;
}
.roster {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
  font-size: 0.9rem;
}
article,
.empty {
  padding: clamp(1rem, 2cqw, 1.5rem);
}
article + article {
  border-top: 1px solid var(--color-border);
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(19rem, auto);
  align-items: center;
  gap: 1.25rem;
}
.identity {
  gap: 0.9rem;
}
.identity h2,
.event h2 {
  font-size: 1rem;
  line-height: 1.4;
}
.identity > div,
.event > div {
  min-width: 0;
}
.avatar {
  display: grid;
  place-items: center;
  width: 2.75rem;
  aspect-ratio: 1;
  flex-shrink: 0;
  border-radius: 50%;
  color: var(--color-link);
  background: var(--color-accent-glow);
  font-weight: 700;
}
article p,
time,
.time,
.empty {
  font-size: 0.84rem;
  color: var(--color-text-muted);
}
article p {
  margin-top: 0.18rem;
}
.row .actions {
  justify-content: flex-end;
}
.positive {
  color: var(--color-success);
}
.crown {
  color: var(--color-link);
  margin-right: 0.22rem;
}
.danger {
  color: var(--color-danger);
}
@container (max-width:54rem) {
  .row {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    gap: 1rem;
  }
  .row .actions {
    grid-column: 1/-1;
    justify-content: start;
  }
}
@container (max-width:40rem) {
  .filter {
    display: grid;
    width: 100%;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filter button {
    padding: 0.35rem 0.2rem;
    font-size: clamp(0.73rem, 2.9cqw, 0.875rem);
    min-height: 44px;
  }
  .row {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.7rem;
  }
  .row > div:nth-child(2) {
    margin-left: 3.65rem;
  }
  .row .actions .btn {
    flex: auto;
  }
  .actions .btn--primary {
    flex: 1;
  }
  .page-head .actions {
    width: 100%;
  }
  .event {
    gap: 0.4rem;
  }
}
</style>
