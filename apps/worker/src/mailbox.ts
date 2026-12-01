import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Mail {
  id: string; // stable id: the same event + recipient always gives the same id
  to: string;
  subject: string;
  text: string;
}

// A fake mail provider: one JSON file per mail plus a human-readable mailbox.log.
// In production this is an HTTP call to an email API (with the same idempotency idea:
// most providers accept an idempotency key).
export async function sendMail(dir: string, mail: Mail): Promise<'sent' | 'duplicate'> {
  await mkdir(dir, { recursive: true });
  try {
    // flag "wx": fail if the file exists. A retried job does not send the mail twice.
    await writeFile(join(dir, `${mail.id}.json`), JSON.stringify(mail, null, 2), { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return 'duplicate';
    throw err;
  }
  const line = `${new Date().toISOString()} to=${mail.to} subject=${JSON.stringify(mail.subject)}\n`;
  await appendFile(join(dir, 'mailbox.log'), line);
  return 'sent';
}
