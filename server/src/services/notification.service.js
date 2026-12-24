import nodemailer from 'nodemailer';
import Notification from '../models/Notification.js';

let transporter;
function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 587),
      secure: String(SMTP_SECURE).toLowerCase() === 'true',
      auth: { user: SMTP_USER, pass: SMTP_PASS }
    });
  }
  return transporter;
}

async function sendOne(notification, { forceFailure = false } = {}) {
  try {
    if (forceFailure) throw new Error('Simulated notification delivery failure from test tools.');

    const mailer = getTransporter();
    const lead = await notification.populate({ path: 'lead', populate: { path: 'service' } });
    const provider = await notification.populate('provider');
    const subject = `New ${lead.lead.service.name} enquiry received`;
    const text = [
      `Hello ${provider.provider.name},`,
      '',
      'A new enquiry has been assigned to you.',
      `Customer: ${lead.lead.customerName}`,
      `Mobile: ${lead.lead.mobileNumber}`,
      `City: ${lead.lead.city}`,
      `Service: ${lead.lead.service.name}`,
      `Description: ${lead.lead.description}`,
      '',
      '— Prowider'
    ].join('\n');

    if (mailer) {
      await mailer.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: notification.recipient,
        subject,
        text
      });
    } else {
      // Development adapter: records a successful simulated delivery without requiring SMTP.
      console.log(`[notification preview] To: ${notification.recipient}\n${subject}\n${text}`);
    }

    notification.status = 'sent';
    notification.sentAt = new Date();
    notification.lastError = null;
    notification.attempts += 1;
    await notification.save();
    return { success: true };
  } catch (error) {
    notification.status = 'failed';
    notification.lastError = error.message;
    notification.attempts += 1;
    await notification.save();
    return { success: false, error: error.message };
  }
}

export async function deliverNotificationsForLead(leadId, { forceFailure = false } = {}) {
  const notifications = await Notification.find({ lead: leadId, status: { $in: ['pending', 'failed'] } });
  const results = [];
  for (const notification of notifications) {
    results.push(await sendOne(notification, { forceFailure }));
  }
  return results;
}

export async function retryNotification(notificationId) {
  const notification = await Notification.findById(notificationId);
  if (!notification) return null;
  return sendOne(notification);
}

export async function retryFailedNotificationsForLead(leadId) {
  return deliverNotificationsForLead(leadId);
}
