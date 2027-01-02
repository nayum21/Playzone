const express = require('express');
const { query } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { assertUuid } = require('../utils/validators');

const router = express.Router();

router.use(authenticate);

/**
 * GET /api/notifications
 * Returns logged-in user's personal + broadcast notifications sorted newest first, plus unreadCount.
 */
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);

    const [listRes, countRes] = await Promise.all([
      query(
        `SELECT n.id, n.user_id, n.title, n.message, n.type, n.created_at,
                CASE
                  WHEN n.user_id IS NULL THEN (nr.notification_id IS NOT NULL)
                  ELSE n.is_read
                END AS is_read
           FROM notifications n
           LEFT JOIN notification_reads nr
             ON nr.notification_id = n.id AND nr.user_id = $1
          WHERE n.user_id = $1 OR n.user_id IS NULL
          ORDER BY n.created_at DESC
          LIMIT $2`,
        [userId, limit]
      ),
      query(
        `SELECT COUNT(*)::int AS unread_count
           FROM notifications n
           LEFT JOIN notification_reads nr
             ON nr.notification_id = n.id AND nr.user_id = $1
          WHERE (n.user_id = $1 AND n.is_read = false)
             OR (n.user_id IS NULL AND nr.notification_id IS NULL)`,
        [userId]
      ),
    ]);

    return res.json({
      notifications: listRes.rows.map((r) => ({
        id: r.id,
        title: r.title,
        message: r.message,
        type: r.type,
        isBroadcast: r.user_id === null,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      })),
      unreadCount: Number(countRes.rows[0]?.unread_count || 0),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/notifications/read-all
 * Marks all personal + visible broadcast notifications as read for the logged-in user.
 */
router.patch('/read-all', async (req, res, next) => {
  try {
    const userId = req.user.id;
    await Promise.all([
      query(
        `UPDATE notifications
            SET is_read = true
          WHERE user_id = $1 AND is_read = false`,
        [userId]
      ),
      query(
        `INSERT INTO notification_reads (notification_id, user_id)
         SELECT n.id, $1
           FROM notifications n
           LEFT JOIN notification_reads nr
             ON nr.notification_id = n.id AND nr.user_id = $1
          WHERE n.user_id IS NULL AND nr.notification_id IS NULL
         ON CONFLICT (notification_id, user_id) DO NOTHING`,
        [userId]
      ),
    ]);
    return res.json({ success: true, unreadCount: 0 });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single personal or broadcast notification as read for the logged-in user.
 */
router.patch('/:id/read', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'notification ID');
    const userId = req.user.id;

    const existing = await query(
      `SELECT id, user_id FROM notifications WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)`,
      [id, userId]
    );
    const row = existing.rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    if (row.user_id === null) {
      await query(
        `INSERT INTO notification_reads (notification_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (notification_id, user_id) DO NOTHING`,
        [id, userId]
      );
    } else {
      await query(
        `UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
    }

    return res.json({ success: true, id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
