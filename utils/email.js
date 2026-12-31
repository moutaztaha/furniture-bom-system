const nodemailer = require('nodemailer');
const logger = require('./logger');

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: String(SMTP_SECURE || '').toLowerCase() === 'true',
    auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
  return transporter;
}

async function sendEmail(to, subject, html, attachments = [], cc = undefined, bcc = undefined) {
  try {
    const t = getTransporter();
    const info = await t.sendMail({
      from: process.env.SMTP_FROM || 'no-reply@system.local',
      to,
      cc,
      bcc,
      subject,
      html,
      attachments: Array.isArray(attachments) && attachments.length > 0 ? attachments : undefined,
    });
    logger.info('Email sent:', info.messageId || info);
    return info;
  } catch (e) {
    logger.warn('Email send failed:', e.message || e);
    throw e;
  }
}

module.exports = { sendEmail };