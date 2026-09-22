const nodemailer = require("nodemailer");

let transporter;

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !user || !pass) {
    throw new Error("SMTP_HOST, SMTP_USER, and SMTP_PASSWORD must be configured");
  }

  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: { user, pass },
    });
  }
  return transporter;
}

async function sendTaskReadyForApproval({ recipients, taskName, applicationName }) {
  if (!recipients.length) return;
  const mailer = getTransporter();
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  const text = `Task "${taskName}" in Application "${applicationName}" is ready for approval`;

  await Promise.all(recipients.map((recipient) => mailer.sendMail({
    from,
    to: recipient,
    subject: "Task Management System",
    text,
  })));
}

module.exports = { sendTaskReadyForApproval };
