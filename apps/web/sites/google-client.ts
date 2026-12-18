import type { Env } from './app';
export function googleClient(env: Env) {
  const id = env.GOOGLE_CLIENT_ID?.trim();
  return id && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.apps\.googleusercontent\.com$/.test(id)
    ? id
    : undefined;
}
