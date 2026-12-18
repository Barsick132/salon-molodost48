import { createRequire } from 'node:module';
import { afterEach, vi } from 'vitest';
import type { InviteResult, TeamMember, TeamOverview } from '@molodost/shared';
import type { Env } from '../../../sites/app';
import { teamRoute } from '../../../sites/team';
import schema from '../../../../../drizzle/0006_team.sql?raw';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
const instances: { close(): void }[] = [];
afterEach(() => {
  for (const db of instances.splice(0)) db.close();
  vi.clearAllMocks();
});

export const owner: TeamMember = {
  id: crypto.randomUUID(),
  email: 'owner@example.org',
  displayName: 'Owner',
  role: 'owner',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastLoginAt: null,
};
export const identity = { id: 'google:abc123', email: 'editor@example.org', displayName: 'Editor' };
export const origin = 'https://salon.example';
export const tokenOf = (result: InviteResult) => new URL(result.url).hash.slice(1);
export const invite = { email: identity.email, role: 'editor', hours: 48 };

export function fixture() {
  const db = new DatabaseSync(':memory:');
  instances.push(db);
  db.exec(schema);
  const env: Env = {
    ADMIN_EMAIL: owner.email,
    GOOGLE_CLIENT_ID: '123-team.apps.googleusercontent.com',
    BUCKET: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
    DB: {
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const results = await Promise.all(statements.map((statement) => statement.run()));
          db.exec('COMMIT');
          return results;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
      prepare(sql) {
        const query = db.prepare(sql);
        let args: (string | number)[] = [];
        return {
          bind(...values) {
            args = values;
            return this;
          },
          async first<T>() {
            return (query.get(...args) as T | undefined) ?? null;
          },
          async all<T>() {
            return { results: query.all(...args) as T[] };
          },
          async run() {
            return { meta: { changes: Number(query.run(...args).changes) } };
          },
        };
      },
    },
  };
  const action = (path = '', method = 'GET', body?: unknown, user = owner) =>
    teamRoute(
      new Request(origin + '/api/admin/team' + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
      user,
    );
  const overview = async (): Promise<TeamOverview> => (await action()).json();
  const create = async (data = invite): Promise<InviteResult> =>
    (await action('/invites', 'POST', data)).json();
  return { db, env, action, overview, create };
}
