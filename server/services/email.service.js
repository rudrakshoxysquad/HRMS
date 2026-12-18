import nodemailer from 'nodemailer';
import env from '../config/env.js';

export function isSmtpConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

let cachedTransporter = null;

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

/**
 * Sends a real email via configured SMTP provider.
 * Never claims success when SMTP is not configured.
 */
export async function sendEmail({ to, subject, html, text }) {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      sent: false,
      status: 'skipped_unconfigured',
      reason: 'SMTP credentials are not configured in environment variables.',
    };
  }

  try {
    const info = await transporter.sendMail({
      from: `"${env.smtp.fromName}" <${env.smtp.fromEmail}>`,
      to,
      subject,
      text: text || html?.replace(/<[^>]+>/g, '') || '',
      html,
    });
    return { sent: true, status: 'sent', messageId: info.messageId };
  } catch (error) {
    return { sent: false, status: 'failed', reason: error.message };
  }
}
