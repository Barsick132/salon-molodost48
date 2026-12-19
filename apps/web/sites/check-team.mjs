import { expect } from '@playwright/test';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const address = 'staff@example.org';
export async function checkTeam({ createContext, owner, fetchSite }) {
  const context = await createContext(() => owner['oai-authenticated-user-email']);
  const admin = await context.newPage();
  let email = '';
  const staff = await createContext(() => email);
  const employee = await staff.newPage();
  try {
    await admin.goto('/admin/team');
    await expect(admin.getByRole('link', { name: 'Команда' })).toBeVisible();
    await expect(admin.getByText('Владелец', { exact: true })).toBeVisible();
    await admin.setViewportSize({ width: 360, height: 780 });
    await button(admin, 'Пригласить сотрудника').click();
    const dialog = admin.getByRole('dialog');
    await dialog.getByLabel('Электронная почта').fill(address);
    await expect(dialog.locator('select').first()).toHaveValue('admin');
    await button(dialog, 'Создать приглашение').click();
    const link = dialog.getByLabel('Одноразовая ссылка');
    await expect(link).toBeVisible();
    const url = await link.inputValue();
    expect(url).toMatch(/\/admin\/invite#[0-9a-f]{64}$/);
    const gmail = new URL(
      await dialog.getByRole('link', { name: 'Открыть Gmail' }).getAttribute('href'),
    );
    expect(gmail.hostname).toBe('mail.google.com');
    expect(gmail.searchParams.get('to')).toBe(address);
    expect(gmail.searchParams.get('body')).toContain(url);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await button(dialog, 'Готово').click();
    await expect(admin.getByText('Ожидает ответа')).toBeVisible();
    expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await employee.goto(url);
    const signin = employee.getByRole('link', { name: 'Войти через ChatGPT' });
    await expect(signin).toHaveAttribute(
      'href',
      '/signin-with-chatgpt?return_to=%2Fadmin%2Finvite',
    );
    await expect(employee).toHaveURL(owner.origin + '/admin/invite');
    // Simulate the same-tab identity redirect. No messages or external requests are sent.
    await employee.route('**/signin-with-chatgpt?*', (route) => {
      email = address;
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<script>location.replace("/admin/invite")</script>',
      });
    });
    await signin.click();
    const accept = button(employee, 'Принять приглашение');
    await expect(accept).toBeVisible();
    const headers = {
      ...owner,
      'oai-authenticated-user-email': address,
      'oai-authenticated-user-id': 'member-' + address,
    };
    const request = (path, method = 'GET', body) =>
      fetchSite('/api/' + path, {
        method,
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const status = async (path, code, method, body) =>
      expect((await request(path, method, body)).status, path).toBe(code);
    await status('admin/services', 403);
    await accept.click();
    await expect(employee.locator('.services-tab .data-row')).toHaveCount(66);
    await expect(employee.getByRole('link', { name: 'Команда' })).toHaveCount(0);
    await status('admin/team', 403);
    await status('admin/team/invites', 403, 'POST', {
      email: 'test@example.org',
      role: 'admin',
      hours: 48,
    });
    await status('team/accept', 403, 'POST', { token: new URL(url).hash.slice(1) });
    const settings = await (await request('settings')).json();
    expect(settings.analyticsExcluded).toBe(true);
    expect(settings.googleAnalyticsId).toBeUndefined();
    expect(await (await request('services')).json()).toHaveProperty('categories');
    const home = await (await fetchSite('/', { headers })).text();
    expect(
      JSON.parse(home.match(/id="initial-page">([\s\S]+?)<\/script>/)[1]).settings
        .analyticsExcluded,
    ).toBe(true);
    await button(admin, 'Обновить список').click();
    await expect(admin.getByText('Принято', { exact: true })).toBeVisible();
    await button(admin, 'Активные').click();
    await button(admin, 'Изменить роль').click();
    await dialog.locator('select').selectOption('editor');
    await button(dialog, 'Сохранить').click();
    await expect(admin.getByText('Роль изменена.')).toBeVisible();
    await employee.goto('/admin/settings');
    await expect(employee).toHaveURL(owner.origin + '/admin/blocks');
    await expect(employee.locator('.block-row').first()).toBeVisible();
    await expect(employee.getByRole('link', { name: 'Настроить услуги' })).toHaveCount(0);
    await status('admin/gallery', 200);
    await status('admin/vacancies', 200);
    await status('admin/promotions', 200);
    await status('admin/products', 200);
    await status('admin/site/brand', 403, 'PUT', { brandName: 'Редактор' });
    await status('admin/services', 403);
    await status('admin/analytics', 403);
    await button(admin, 'Изменить роль').click();
    await dialog.locator('select').selectOption('analyst');
    await button(dialog, 'Сохранить').click();
    await expect(admin.getByText('Аналитик', { exact: true })).toBeVisible();
    await employee.goto('/admin');
    await expect(employee).toHaveURL(owner.origin + '/admin/analytics');
    await expect(employee.getByRole('heading', { name: 'Аналитика', exact: true })).toBeVisible();
    await status('admin/blocks', 403);
    await status('admin/media', 403, 'POST', {});
    await button(admin, 'Заблокировать').click();
    await button(dialog, 'Заблокировать').click();
    await expect(admin.getByText(/Доступ закрыт/)).toBeVisible();
    await status('admin/auth/me', 403);
    await employee.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(employee.getByText(/нет доступа/)).toBeVisible();
    await button(admin, 'Заблокированные').click();
    await button(admin, 'Вернуть доступ').click();
    await button(dialog, 'Вернуть доступ').click();
    await expect(admin.getByText('Доступ восстановлен.')).toBeVisible();
    await status('admin/auth/me', 200);
    await button(admin, 'Журнал действий').click();
    await expect(admin.getByText(/Принято приглашение/)).toBeVisible();
    await expect(admin.getByText(/Доступ заблокирован/)).toBeVisible();
    console.log(
      'Team invitations, Gmail draft, role restrictions, analytics exclusions, revocation and audit passed.',
    );
  } finally {
    await staff.close();
    await context.close();
  }
}
