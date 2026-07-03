/**
 * Email plugin — SMTP transport via nodemailer.
 *
 * Reads config from env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM).
 * When SMTP_HOST is not set, app.email.send() is a no-op that logs the message
 * and returns { ok: false, reason: 'smtp_disabled' } so dev environments work
 * without SMTP.
 *
 * Usage:
 *   const result = await app.email.send({
 *     to: 'user@example.com',
 *     subject: 'Reset your password',
 *     html: '<p>Click <a href="...">here</a> to reset</p>',
 *   });
 */

import fp from 'fastify-plugin';
import nodemailer, { type Transporter } from 'nodemailer';

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
};

export type EmailResult =
  | { ok: true; messageId: string }
  | { ok: false; reason: 'smtp_disabled' | 'send_failed'; error?: string };

declare module 'fastify' {
  interface FastifyInstance {
    email: {
      isEnabled(): boolean;
      send(msg: EmailMessage): Promise<EmailResult>;
    };
  }
}

/**
 * Read SMTP settings from env. Returns null when any of
 * SMTP_HOST/SMTP_USER/SMTP_PASS is missing. Exported for unit tests.
 */
export function readSmtpEnv(env: NodeJS.ProcessEnv = process.env): {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
  family: 4;
} | null {
  const host = env.SMTP_HOST;
  const port = Number(env.SMTP_PORT ?? '587');
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  const from = env.SMTP_FROM ?? user;
  const secure = env.SMTP_SECURE === 'true' || port === 465;
  return { host, port, user, pass, from, secure, family: 4 };
}

/**
 * Convert an HTML body to a plain-text fallback for clients that don't
 * render HTML. Exported for unit tests.
 */
export function htmlToText(html: string): string {
  return html.replace(/<[^>]+>/g, '');
}

export default fp(
  async (app) => {
    const cfg = readSmtpEnv();
    const from = cfg?.from ?? 'noreply@molodost48.ru';

    let transporter: Transporter | null = null;
    if (cfg) {
      transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        // Force IPv4: our VPS has no IPv6 connectivity, so default DNS lookup
        // that tries AAAA first will fail with ENETUNREACH.
        family: cfg.family,
        auth: { user: cfg.user, pass: cfg.pass },
        tls: { rejectUnauthorized: true },
      } as unknown as Parameters<typeof nodemailer.createTransport>[0]);
      app.log.info(
        { host: cfg.host, port: cfg.port, user: cfg.user, from },
        'SMTP transport initialized',
      );
    } else {
      app.log.warn(
        'SMTP not configured (SMTP_HOST/USER/PASS missing). Email sends will be no-ops.',
      );
    }

    app.decorate('email', {
      isEnabled: () => transporter !== null,

      async send(msg: EmailMessage): Promise<EmailResult> {
        if (!transporter) {
          app.log.warn(
            { to: msg.to, subject: msg.subject },
            'SMTP disabled — would have sent email (content not logged)',
          );
          return { ok: false, reason: 'smtp_disabled' };
        }
        try {
          const info = await transporter.sendMail({
            from,
            to: msg.to,
            subject: msg.subject,
            html: msg.html,
            text: msg.text ?? htmlToText(msg.html),
            replyTo: msg.replyTo,
            headers: { 'X-Mailer': 'molodost48-api/1.0' },
          });
          app.log.info({ to: msg.to, messageId: info.messageId }, 'Email sent');
          return { ok: true, messageId: info.messageId };
        } catch (err) {
          app.log.error({ err, to: msg.to }, 'Email send failed');
          return {
            ok: false,
            reason: 'send_failed',
            error: err instanceof Error ? err.message : String(err),
          };
        }
      },
    });
  },
  { name: 'email' },
);
