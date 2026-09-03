import type { Env } from '../env';

// ---------------------------------------------------------------------------
// Email provider abstraction. Transactional email provider is configurable:
//  - RESEND_API_KEY set  -> Resend HTTP API
//  - otherwise           -> console transport (dev / self-hosted SMTP via
//                           edge proxy can be added by implementing Provider)
// The application never becomes the company's mailbox provider; this is only
// for transactional notifications. Supabase Auth handles verification/reset
// emails through its own SMTP configuration.
// ---------------------------------------------------------------------------

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export interface EmailProvider {
  send(msg: EmailMessage): Promise<void>;
}

class ResendProvider implements EmailProvider {
  constructor(private apiKey: string, private from: string) {}
  async send(msg: EmailMessage): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error('[email:resend-failed]', res.status, body.slice(0, 300));
      throw new Error('Email delivery failed');
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
class ConsoleProvider implements EmailProvider {
  async send(msg: EmailMessage): Promise<void> {
    console.info('[email:console]', JSON.stringify({ to: msg.to, subject: msg.subject }));
  }
}
void (0 as unknown as { new (): EmailProvider });

export function emailProvider(env: Env): EmailProvider | null {
  if (!env.RESEND_API_KEY) return null;
  return new ResendProvider(env.RESEND_API_KEY, env.EMAIL_FROM ?? 'WAHJ <onboarding@resend.dev>');
}

export async function sendEmail(env: Env, msg: EmailMessage): Promise<void> {
  const provider = emailProvider(env);
  if (!provider) {
    console.info('[email:skipped-no-provider]', msg.to, msg.subject);
    return;
  }
  await provider.send(msg);
}

// ------------------------------------------------------------- templates ---
const layout = (title: string, bodyHtml: string) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111">
  <h2 style="font-size:18px;margin:0 0 16px">WAHJ — ${title}</h2>
  <div style="font-size:14px;line-height:1.6">${bodyHtml}</div>
  <p style="color:#888;font-size:12px;margin-top:32px">This is an automated message from the WAHJ company platform.</p>
</div>`;

export const templates = {
  taskAssigned: (name: string, taskTitle: string, project: string, link: string) => ({
    subject: `New task assigned: ${taskTitle}`,
    html: layout('Task assigned', `<p>Hi ${name},</p><p>You have been assigned <b>${taskTitle}</b> on project <b>${project}</b>.</p><p><a href="${link}">Open task</a></p>`),
    text: `You have been assigned "${taskTitle}" on ${project}. Open: ${link}`,
  }),
  leaveDecision: (name: string, status: string, dates: string, note?: string) => ({
    subject: `Your leave request was ${status}`,
    html: layout(
      `Leave ${status}`,
      `<p>Hi ${name},</p><p>Your leave request for <b>${dates}</b> has been <b>${status}</b>.</p>${note ? `<p>Note: ${note}</p>` : ''}`,
    ),
    text: `Your leave request (${dates}) was ${status}.`,
  }),
  leaveRequested: (approverName: string, employee: string, dates: string, link: string) => ({
    subject: `Leave request awaiting your review: ${employee}`,
    html: layout('Leave request', `<p>Hi ${approverName},</p><p><b>${employee}</b> requested leave for <b>${dates}</b>.</p><p><a href="${link}">Review request</a></p>`),
    text: `${employee} requested leave (${dates}). Review: ${link}`,
  }),
  announcement: (title: string, excerpt: string, link: string) => ({
    subject: `Announcement: ${title}`,
    html: layout('Announcement', `<p><b>${title}</b></p><p>${excerpt}</p><p><a href="${link}">Read more</a></p>`),
    text: `${title} — ${excerpt} (${link})`,
  }),
  welcome: (name: string, loginUrl: string) => ({
    subject: 'Welcome to the WAHJ platform',
    html: layout('Welcome', `<p>Hi ${name},</p><p>Your account is ready. Sign in with your company email to get started.</p><p><a href="${loginUrl}">Sign in</a></p>`),
    text: `Welcome ${name}. Sign in at ${loginUrl}`,
  }),
};
