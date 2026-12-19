import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import type { TeamOverview } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import TeamPage from '@/pages/admin/TeamPage.vue';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  api: vi.fn(),
}));
const mock = vi.mocked(api);
const owner = {
  id: 'owner',
  email: 'owner@example.com',
  displayName: 'Владелец',
  role: 'owner',
  isActive: true,
  lastLoginAt: null,
  createdAt: '2026-06-01T10:00:00Z',
} as const;
const team: TeamOverview = {
  members: [owner],
  invitations: [],
  audit: [],
  delivery: 'manual',
  login: 'sites',
};
const invite = {
  email: 'family+tag@example.com',
  url: 'https://salon.example/admin/invite#secret',
  sent: false,
  role: 'admin',
  expiresAt: '2030-12-15T09:00:00Z',
};
enableAutoUnmount(afterEach);
beforeEach(() => {
  setActivePinia(createPinia());
  useSiteStore().settings.brand.name = 'Красота & стиль';
  mock.mockReset();
});
async function start(data: TeamOverview = team) {
  mock.mockResolvedValueOnce(data);
  const page = mount(TeamPage, { attachTo: document.body });
  await flushPromises();
  const click = (label: string) =>
    page
      .findAll('button')
      .find((btn) => btn.text() === label)!
      .trigger('click');
  return { page, click };
}

it('prepares both mail clients with a personalized letter and the exact single-use link, without claiming delivery', async () => {
  const { page, click } = await start();
  expect(page.find('article button').exists()).toBe(false);
  await click('Пригласить сотрудника');
  await page.get('input[type=email]').setValue(invite.email);
  mock.mockResolvedValueOnce(invite).mockResolvedValueOnce(team);
  await page.get('form').trigger('submit');
  await flushPromises();
  expect(mock).toHaveBeenCalledWith(
    '/admin/team/invites',
    expect.objectContaining({
      method: 'POST',
      body: { email: invite.email, role: 'admin', hours: 48 },
    }),
  );
  expect(page.text()).not.toContain('Приглашение отправлено');
  await page.get('textarea').setValue('Привет, мама! #1 & 2');
  const links = page.findAll('a').map((a) => new URL(a.attributes('href')!));
  expect(links[0]!.searchParams.get('to')).toBe(invite.email);
  expect(decodeURIComponent(links[1]!.pathname)).toBe(invite.email);
  for (const href of links) {
    expect(href.searchParams.get('su') ?? href.searchParams.get('subject')).toContain(
      'Красота & стиль',
    );
    const body = href.searchParams.get('body');
    expect(body).toContain('Привет, мама! #1 & 2');
    expect(body).toContain('ChatGPT');
    expect(body).toContain('Администратор');
    expect(body).toContain('12:00');
    expect(body).toContain(invite.url);
  }
  await click('Готово');
  expect(page.html()).not.toContain('secret');
});

it('keeps the address on conflict, offers manual recovery when mail fails even if list refresh fails', async () => {
  const { page, click } = await start({ ...team, login: 'google', delivery: 'resend' });
  await click('Пригласить сотрудника');
  await page.get('input[type=email]').setValue(invite.email);
  mock.mockRejectedValueOnce(new ApiError(409, 'conflict', 'Уже добавлен'));
  await page.get('form').trigger('submit');
  await flushPromises();
  expect(page.get('dialog [role=alert]').text()).toContain('Уже добавлен');
  expect(page.get<HTMLInputElement>('dialog input').element.value).toBe(invite.email);
  mock
    .mockResolvedValueOnce({ ...invite, warning: 'Отправьте вручную.' })
    .mockRejectedValueOnce(new Error());
  await page.get('form').trigger('submit');
  await flushPromises();
  expect(page.get('dialog').text()).toContain('Отправьте вручную.');
  expect(page.get<HTMLInputElement>('dialog input').element.value).toBe(invite.url);
  expect(new URL(page.get('a').attributes('href')!).searchParams.get('body')).not.toContain(
    'ChatGPT',
  );
});

it('offers only delegated roles and confirms blocking before sending a change', async () => {
  const staff = {
    ...owner,
    id: 'employee',
    email: invite.email,
    displayName: 'Анна',
    role: 'admin' as const,
  };
  const { page, click } = await start({ ...team, members: [owner, staff] });
  await click('Изменить роль');
  expect(page.findAll('option').map((o) => o.attributes('value'))).toEqual([
    'admin',
    'editor',
    'analyst',
  ]);
  await page.get('select').setValue('analyst');
  mock
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ ...team, members: [owner, { ...staff, role: 'analyst' }] });
  await page.get('form').trigger('submit');
  await flushPromises();
  expect(mock).toHaveBeenCalledWith(
    '/admin/team/members/employee',
    expect.objectContaining({ method: 'PATCH', body: { role: 'analyst' } }),
  );
  expect(page.text()).toContain('Аналитик');
  await click('Заблокировать');
  expect(useDialog().state.value.open).toBe(true);
  useDialog().answer(false);
  await flushPromises();
  expect(mock).toHaveBeenCalledTimes(3);
});

it('requires a new link for an expired invitation and keeps the old one out of the document', async () => {
  const expired = {
    id: 'id-expired',
    email: invite.email,
    role: 'editor' as const,
    status: 'expired' as const,
    createdAt: '2025-01-01',
    expiresAt: '2025-01-03',
  };
  const { page, click } = await start({ ...team, delivery: 'resend', invitations: [expired] });
  await click('Приглашения');
  expect(page.text()).toContain('Срок истёк');
  expect(page.text()).not.toContain('Отозвать');
  await click('Отправить снова');
  expect(useDialog().state.value.message).toContain(expired.email);
  mock
    .mockResolvedValueOnce({ ...invite, sent: true })
    .mockResolvedValueOnce({ ...team, delivery: 'resend' });
  useDialog().answer(true);
  await flushPromises();
  expect(mock).toHaveBeenCalledWith(
    '/admin/team/invites/id-expired/resend',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(page.text()).toContain('Приглашение отправлено');
  expect(page.find('a[href^="mailto"]').exists()).toBe(false);
  await click('Готово');
  expect(page.html()).not.toContain(invite.url);
});

it('keeps revocation available on the private preview without issuing unusable links', async () => {
  const entry = {
    id: 'pending',
    email: invite.email,
    role: invite.role,
    status: 'pending' as const,
    createdAt: '2025-01-01',
    expiresAt: '2099-01-01',
  };
  const preview = { ...team, canInvite: false };
  const { page, click } = await start({ ...preview, invitations: [entry] });
  expect(page.text()).toContain('через Google');
  expect(page.text()).not.toContain('Пригласить сотрудника');
  const tab = page.findAll('button').find((b) => b.text().startsWith('Приглашения'))!;
  await tab.trigger('click');
  expect(page.text()).not.toContain('Новая ссылка');
  await click('Отозвать');
  mock.mockResolvedValueOnce(undefined).mockResolvedValueOnce(preview);
  useDialog().answer(true);
  await flushPromises();
  expect(mock).toHaveBeenCalledWith(
    '/admin/team/invites/pending',
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(page.text()).toContain('Приглашений пока нет');
  expect(page.text()).not.toContain('Пригласить сотрудника');
});
