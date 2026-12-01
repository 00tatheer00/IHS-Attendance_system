import "server-only";

/** Brevo (transactional email) settings, from environment variables set in Vercel. */
export function emailConfig() {
  const apiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.EMAIL_FROM_ADDRESS;
  const fromName = process.env.EMAIL_FROM_NAME || "IHS Attendance";
  return { ready: !!apiKey && !!fromEmail, apiKey, fromEmail, fromName };
}

/** Emails per day we allow ourselves (Brevo free plan: 300/day). */
export const EMAIL_DAILY_LIMIT = Number(process.env.EMAIL_DAILY_LIMIT || 290);

export interface OutgoingEmail {
  to: { email: string; name: string };
  subject: string;
  html: string;
  text: string;
  tag: string;
}

/** Sends one email through Brevo. Returns an error message, or null when accepted. */
export async function sendEmail(m: OutgoingEmail): Promise<string | null> {
  const cfg = emailConfig();
  if (!cfg.ready) return "Email is not set up (BREVO_API_KEY / EMAIL_FROM_ADDRESS missing).";
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": cfg.apiKey!, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: cfg.fromEmail, name: cfg.fromName },
        to: [m.to],
        subject: m.subject,
        htmlContent: m.html,
        textContent: m.text,
        tags: [m.tag],
      }),
      cache: "no-store",
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return `Brevo ${res.status}: ${body?.message ?? res.statusText}`;
  } catch (e) {
    return `Could not reach Brevo: ${(e as Error).message}`;
  }
}

/** Runs `fn` over `items`, `n` at a time. */
export async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]!);
      }
    }),
  );
  return out;
}
