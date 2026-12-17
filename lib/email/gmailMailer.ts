import 'server-only';
import nodemailer from 'nodemailer';

export const DEFAULT_REMINDER_RECIPIENT = 'ebomponis@gmail.com, info@ephtopia.eu';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface GmailMailerConfig {
  user: string;
  appPassword: string;
  defaultTo: string;
  fromName: string;
}

function parseRecipientList(rawValue: string, envLabel: string): string {
  const recipients = rawValue
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    throw new Error(`Invalid ${envLabel}: must contain at least one email address`);
  }

  for (const recipient of recipients) {
    if (!EMAIL_REGEX.test(recipient)) {
      throw new Error(`Invalid email address in ${envLabel}: "${recipient}"`);
    }
  }

  return recipients.join(', ');
}

/** Validates and normalizes Gmail SMTP configuration from server environment variables. */
export function getGmailMailerConfig(): GmailMailerConfig {
  const rawUser = process.env.GMAIL_SMTP_USER?.trim();
  if (!rawUser) {
    throw new Error('Missing required env var: GMAIL_SMTP_USER');
  }
  if (!EMAIL_REGEX.test(rawUser)) {
    throw new Error(`Invalid GMAIL_SMTP_USER email format: "${rawUser}"`);
  }

  const rawPassword = process.env.GMAIL_SMTP_APP_PASSWORD;
  const appPassword = rawPassword ? rawPassword.replace(/\s+/g, '') : '';
  if (!appPassword) {
    throw new Error('Missing required env var: GMAIL_SMTP_APP_PASSWORD');
  }

  const rawTo = process.env.CLEANING_REMINDER_TO?.trim() || DEFAULT_REMINDER_RECIPIENT;
  const defaultTo = parseRecipientList(rawTo, 'CLEANING_REMINDER_TO');

  const rawFromName = (process.env.EMAIL_FROM_NAME || 'Ephtopia Cleans')
    .replace(/[\r\n"]+/g, ' ')
    .trim();

  return {
    user: rawUser,
    appPassword,
    defaultTo,
    fromName: rawFromName || 'Ephtopia Cleans',
  };
}

export interface SendCleaningReminderParams {
  to?: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends a cleaning reminder email via Gmail SMTPS (port 465) using an App Password. */
export async function sendCleaningReminderEmail(
  params: SendCleaningReminderParams
): Promise<{ messageId: string; to: string }> {
  const config = getGmailMailerConfig();
  const recipient = params.to?.trim()
    ? parseRecipientList(params.to, 'recipient')
    : config.defaultTo;

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: config.user,
      pass: config.appPassword,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    const info = await transporter.sendMail({
      from: `"${config.fromName}" <${config.user}>`,
      to: recipient,
      subject: params.subject.replace(/[\r\n]+/g, ' ').trim(),
      html: params.html,
      text: params.text,
    });

    return {
      messageId: info.messageId,
      to: recipient,
    };
  } finally {
    transporter.close();
  }
}
