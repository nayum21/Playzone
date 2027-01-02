const express = require('express');
const { query, withTransaction } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { isSafeImageSource } = require('../services/paymentService');
const { getAdminAlertConfig } = require('../services/adminAlertService');
const { sendReminderEmail } = require('../services/smsService');
const { assertUuid, createHttpError } = require('../utils/validators');

const router = express.Router();
const VALID_CATEGORIES = new Set(['deposit', 'withdrawal', 'game', 'account', 'general']);
const MAX_SCREENSHOT_LEN = 2_200_000; // ~1.6 MB base64 image

router.use(authenticate);

function cleanScreenshot(raw) {
  const val = raw ? String(raw).trim() : '';
  if (!val) return null;
  if (val.length > MAX_SCREENSHOT_LEN) {
    throw createHttpError(400, 'Screenshot must be under 1.5 MB.');
  }
  if (!isSafeImageSource(val)) {
    throw createHttpError(400, 'Invalid screenshot format. Upload a PNG, JPG, or WEBP image.');
  }
  return val;
}

/**
 * GET /api/support/tickets
 * Logged-in player's support tickets sorted newest activity first.
 */
router.get('/tickets', async (req, res, next) => {
  try {
    const resRows = await query(
      `SELECT t.id, t.subject, t.category, t.status, t.last_message_at, t.created_at,
              (SELECT COUNT(*)::int FROM support_messages m WHERE m.ticket_id = t.id) AS message_count,
              (SELECT m.message FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
              (SELECT m.sender_role FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_sender
         FROM support_tickets t
        WHERE t.user_id = $1
        ORDER BY t.last_message_at DESC
        LIMIT 50`,
      [req.user.id]
    );
    return res.json({ tickets: resRows.rows });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/support/tickets
 * Create a new support ticket with optional screenshot.
 */
router.post('/tickets', async (req, res, next) => {
  try {
    const subject = String(req.body?.subject || '').trim().slice(0, 160);
    const rawCat = String(req.body?.category || 'general').trim().toLowerCase();
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'general';
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    const screenshotUrl = cleanScreenshot(req.body?.screenshotUrl);

    if (!subject) {
      throw createHttpError(400, 'Please enter a subject for your ticket.');
    }
    if (!message && !screenshotUrl) {
      throw createHttpError(400, 'Please enter a message or attach a screenshot.');
    }

    const created = await withTransaction(async (client) => {
      const tRes = await client.query(
        `INSERT INTO support_tickets (user_id, subject, category, status)
         VALUES ($1, $2, $3, 'open')
         RETURNING id, user_id, subject, category, status, last_message_at, created_at`,
        [req.user.id, subject, category]
      );
      const ticket = tRes.rows[0];
      const mRes = await client.query(
        `INSERT INTO support_messages (ticket_id, sender_role, sender_id, message, screenshot_url)
         VALUES ($1, 'user', $2, $3, $4)
         RETURNING id, ticket_id, sender_role, message, screenshot_url, created_at`,
        [ticket.id, req.user.id, message, screenshotUrl]
      );
      return { ticket, firstMessage: mRes.rows[0] };
    });

    const io = req.app.get('io');
    if (io) {
      io.to('admin').emit('admin:support_alert', {
        ticketId: created.ticket.id,
        subject: created.ticket.subject,
        category: created.ticket.category,
        username: req.user.username,
        message: message || '[Screenshot attached]',
        createdAt: created.ticket.created_at,
      });
    }

    // Optional non-blocking email alert to Admin
    getAdminAlertConfig()
      .then((cfg) => {
        if (cfg.enabled && cfg.email_enabled && cfg.admin_email) {
          return sendReminderEmail({
            to: cfg.admin_email,
            title: `New Support Ticket: ${subject} (${req.user.username})`,
            message: `Category: ${category.toUpperCase()}\nPlayer: ${req.user.username}\n\n${message || '[Screenshot attached]'}\n\nReply inside PZ Admin → Support Inbox.`,
            type: 'alert',
          });
        }
        return null;
      })
      .catch(() => {});

    return res.status(201).json({
      success: true,
      ticket: { ...created.ticket, message_count: 1, last_message: message, last_sender: 'user' },
      messages: [created.firstMessage],
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/support/tickets/:id
 * Ticket details + full message thread (owned by logged-in player).
 */
router.get('/tickets/:id', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'ticket ID');
    const tRes = await query(
      `SELECT id, user_id, subject, category, status, last_message_at, created_at
         FROM support_tickets
        WHERE id = $1 AND user_id = $2`,
      [id, req.user.id]
    );
    const ticket = tRes.rows[0];
    if (!ticket) {
      throw createHttpError(404, 'Support ticket not found.');
    }

    const mRes = await query(
      `SELECT id, ticket_id, sender_role, message, screenshot_url, created_at
         FROM support_messages
        WHERE ticket_id = $1
        ORDER BY created_at ASC`,
      [id]
    );
    return res.json({ ticket, messages: mRes.rows });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/support/tickets/:id/messages
 * Player follow-up reply with optional screenshot.
 */
router.post('/tickets/:id/messages', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'ticket ID');
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    const screenshotUrl = cleanScreenshot(req.body?.screenshotUrl);

    if (!message && !screenshotUrl) {
      throw createHttpError(400, 'Please enter a message or attach a screenshot.');
    }

    const result = await withTransaction(async (client) => {
      const tRes = await client.query(
        `SELECT id, user_id, subject, status FROM support_tickets WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, req.user.id]
      );
      const ticket = tRes.rows[0];
      if (!ticket) {
        throw createHttpError(404, 'Support ticket not found.');
      }

      const mRes = await client.query(
        `INSERT INTO support_messages (ticket_id, sender_role, sender_id, message, screenshot_url)
         VALUES ($1, 'user', $2, $3, $4)
         RETURNING id, ticket_id, sender_role, message, screenshot_url, created_at`,
        [id, req.user.id, message, screenshotUrl]
      );

      const uRes = await client.query(
        `UPDATE support_tickets
            SET status = 'open', last_message_at = NOW()
          WHERE id = $1
          RETURNING id, subject, category, status, last_message_at, created_at`,
        [id]
      );
      return { ticket: uRes.rows[0], msg: mRes.rows[0] };
    });

    const io = req.app.get('io');
    if (io) {
      io.to('admin').emit('admin:support_message', {
        ticketId: id,
        username: req.user.username,
        subject: result.ticket.subject,
        message: result.msg,
      });
    }

    return res.status(201).json({ success: true, ticket: result.ticket, message: result.msg });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
