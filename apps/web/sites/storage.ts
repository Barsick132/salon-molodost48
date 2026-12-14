import { HttpError } from './http';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface Database {
  prepare(sql: string): Statement;
}

type Section = 'settings' | 'blocks' | 'services';

export async function readSection<T>(db: Database, section: Section, defaults: () => T) {
  const row = await db
    .prepare('SELECT document, revision FROM content WHERE section = ?')
    .bind(section)
    .first<{ document: string; revision: number }>();

  return row
    ? { data: JSON.parse(row.document) as T, revision: row.revision }
    : { data: defaults(), revision: 0 };
}

// A section fits into one D1 row. Write only if its revision still matches the
// snapshot used for the mutation, including concurrent first writes.
export async function withSection<T>(
  db: Database,
  section: Section,
  defaults: () => T,
  write: boolean,
  handle: (data: T) => unknown,
) {
  const { data, revision } = await readSection(db, section, defaults);
  const result = handle(data);
  if (write) {
    const document = JSON.stringify(data);
    const statement = revision === 0
      ? db.prepare('INSERT OR IGNORE INTO content (section, document, revision) VALUES (?, ?, 1)')
          .bind(section, document)
      : db.prepare(
          'UPDATE content SET document = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE section = ? AND revision = ?',
        ).bind(document, section, revision);
    if ((await statement.run()).meta.changes !== 1) {
      throw new HttpError(409, 'conflict', 'Данные изменились. Обновите страницу и повторите.');
    }
  }
  return result;
}
