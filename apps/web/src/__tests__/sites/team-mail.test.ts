import { afterEach, it, expect, vi } from 'vitest';
import { delivery, sendInvite } from '../../../sites/team-mail';
import content from '../../../../../drizzle/0000_content.sql?raw';
import { fixture } from './team-fixture';

afterEach(() => vi.unstubAllGlobals());
it('keeps manual delivery offline and sends a single escaped invitation only with explicit mail configuration', async () => {
  const { env, db } = fixture();
  const email = 'recipient@example.org';
  const url = 'https://salon.example/admin/invite#one-time';
  const send = () => sendInvite(env, email, url, 'admin', '2030-12-01T06:30:00.000Z');
  const post = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ id: 'mail1' }));
  vi.stubGlobal('fetch', post);
  expect(delivery(env)).toBe('manual');
  expect(await send()).toBe(false);
  expect(post).not.toHaveBeenCalled();
  env.RESEND_API_KEY = 'test-value';
  env.TEAM_MAIL_FROM = 'Salon <office@example.org>';
  db.exec(content);
  db.prepare("INSERT INTO content(section,document,revision) VALUES('settings',?,1)").run(
    JSON.stringify({ brand: { name: '<salon>' } }),
  );
  expect(await send()).toBe(true);
  expect(post).toHaveBeenCalledOnce();
  const [endpoint, request] = post.mock.calls[0]!;
  expect(endpoint).toBe('https://api.resend.com/emails');
  const mail = JSON.parse(String(request.body));
  expect(mail.to).toEqual([email]);
  expect(mail.html).toContain('&lt;salon&gt;');
  expect(mail.html).not.toContain('<salon>');
  expect(mail.html).toContain(url);
  expect(mail.text).toContain(url);
  expect(mail.text).toContain('Администратор');
  expect(mail.text).toContain('через Google');
  expect(mail.text).not.toContain('test-value');
});
