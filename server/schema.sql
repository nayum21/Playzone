-- ============================================================================
-- PlayZone 24-Game Platform — PostgreSQL Schema
-- ============================================================================
-- Fresh DB usage:
--   createdb playzone
--   psql -d playzone -f schema.sql
--
-- Existing DB upgrade:
--   psql -d playzone -f migrations/002_expand_24_games.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  username        VARCHAR(40)   NOT NULL UNIQUE,
  phone           VARCHAR(20)   UNIQUE,
  email           VARCHAR(255)  UNIQUE,
  password_hash   TEXT          NOT NULL,
  role            VARCHAR(10)   NOT NULL DEFAULT 'user'
                                CHECK (role IN ('user', 'admin')),
  wallet_balance  NUMERIC(12,2) NOT NULL DEFAULT 0
                                CHECK (wallet_balance >= 0),
  is_verified     BOOLEAN       NOT NULL DEFAULT false,
  is_banned       BOOLEAN       NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT users_contact_required CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. otp_verifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_verifications (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier      VARCHAR(255) NOT NULL,
  otp_code_hash   TEXT         NOT NULL,
  purpose         VARCHAR(30)  NOT NULL
                               CHECK (purpose IN ('register', 'login', 'verify', 'reset_password')),
  expires_at      TIMESTAMPTZ  NOT NULL,
  attempts        INTEGER      NOT NULL DEFAULT 0
                               CHECK (attempts >= 0),
  is_used         BOOLEAN      NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_lookup
  ON otp_verifications (identifier, purpose, is_used, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. transactions (immutable wallet ledger)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  type            VARCHAR(30)   NOT NULL
                                CHECK (type IN ('deposit', 'withdrawal', 'bet', 'win', 'refund', 'bonus', 'adjustment')),
  amount          NUMERIC(12,2) NOT NULL,
  balance_after   NUMERIC(12,2) NOT NULL
                                CHECK (balance_after >= 0),
  reference_id    VARCHAR(120)  UNIQUE,
  status          VARCHAR(20)   NOT NULL DEFAULT 'completed'
                                CHECK (status IN ('pending', 'completed', 'failed', 'reversed')),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created
  ON transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type
  ON transactions (type);

-- ---------------------------------------------------------------------------
-- 4. game_rounds (supports all 24 PlayZone games)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game_rounds (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  game_type       VARCHAR(40)  NOT NULL,
  result_data     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  status          VARCHAR(20)  NOT NULL DEFAULT 'open'
                               CHECK (status IN ('open', 'locked', 'settled', 'cancelled')),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_rounds_type_created
  ON game_rounds (game_type, created_at DESC);

-- ---------------------------------------------------------------------------
-- 10. Strict Referrer-Only Reward System (UUID-compatible migrations)
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by_code VARCHAR(20);

CREATE TABLE IF NOT EXISTS referral_settings (
  id                  INTEGER       PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled             BOOLEAN       NOT NULL DEFAULT true,
  bonus_amount        NUMERIC(10,2) NOT NULL DEFAULT 20.00 CHECK (bonus_amount >= 0),
  min_deposit_amount  NUMERIC(10,2) NOT NULL DEFAULT 100.00 CHECK (min_deposit_amount >= 0),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

INSERT INTO referral_settings (id, enabled, bonus_amount, min_deposit_amount)
VALUES (1, true, 20.00, 100.00)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS referrals (
  id                SERIAL        PRIMARY KEY,
  referrer_id       UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_user_id  UUID          NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status            VARCHAR(20)   NOT NULL DEFAULT 'pending'
                                  CHECK (status IN ('pending', 'qualified', 'completed')),
  bonus_amount      NUMERIC(10,2) NOT NULL DEFAULT 20.00 CHECK (bonus_amount >= 0),
  first_deposit_at  TIMESTAMPTZ,
  first_bet_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  qualified_at      TIMESTAMPTZ,
  CONSTRAINT referrals_no_self CHECK (referrer_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_created
  ON referrals (referrer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referrals_status
  ON referrals (status);

-- ---------------------------------------------------------------------------
-- 5. bets (shared across all 24 PlayZone games)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bets (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  round_id        UUID          NOT NULL REFERENCES game_rounds(id) ON DELETE RESTRICT,
  game_type       VARCHAR(40)   NOT NULL,
  selection       VARCHAR(120)  NOT NULL,
  stake           NUMERIC(12,2) NOT NULL
                                CHECK (stake > 0),
  payout          NUMERIC(12,2) NOT NULL DEFAULT 0
                                CHECK (payout >= 0),
  status          VARCHAR(20)   NOT NULL DEFAULT 'placed'
                                CHECK (status IN ('placed', 'won', 'lost', 'refunded')),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bets_user_created
  ON bets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bets_user_game_created
  ON bets (user_id, game_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bets_round_status
  ON bets (round_id, status);

-- ---------------------------------------------------------------------------
-- 6. payment_settings (singleton admin-configurable UPI / QR details)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_settings (
  id              INTEGER       PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  upi_id          VARCHAR(120)  NOT NULL DEFAULT '',
  upi_name        VARCHAR(120)  NOT NULL DEFAULT 'PlayZone',
  qr_image_url    TEXT,
  min_deposit     NUMERIC(12,2) NOT NULL DEFAULT 100 CHECK (min_deposit > 0),
  max_deposit     NUMERIC(12,2) NOT NULL DEFAULT 50000 CHECK (max_deposit >= min_deposit),
  min_withdrawal  NUMERIC(12,2) NOT NULL DEFAULT 100 CHECK (min_withdrawal > 0),
  max_withdrawal  NUMERIC(12,2) NOT NULL DEFAULT 50000 CHECK (max_withdrawal >= min_withdrawal),
  instructions    TEXT          DEFAULT 'Pay via any UPI app using the QR code or UPI ID above, then enter the 12-digit UTR number.',
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

INSERT INTO payment_settings (id, upi_id, upi_name)
VALUES (1, 'playzone@upi', 'PlayZone Official')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 7. deposit_requests (manual UPI / QR deposits with unique UTR guard)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deposit_requests (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  utr             VARCHAR(32)   NOT NULL UNIQUE,
  note            TEXT,
  screenshot_url  TEXT,
  status          VARCHAR(20)   NOT NULL DEFAULT 'pending'
                                CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note      TEXT,
  reviewed_by     UUID          REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deposit_requests_user_created
  ON deposit_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposit_requests_status_created
  ON deposit_requests (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. withdrawal_requests (atomic balance hold on creation, refund on reject)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payout_method   VARCHAR(20)   NOT NULL CHECK (payout_method IN ('upi', 'bank')),
  upi_id          VARCHAR(120),
  account_holder  VARCHAR(120),
  account_number  VARCHAR(40),
  ifsc_code       VARCHAR(20),
  status          VARCHAR(20)   NOT NULL DEFAULT 'pending'
                                CHECK (status IN ('pending', 'paid', 'rejected')),
  admin_note      TEXT,
  reviewed_by     UUID          REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_user_created
  ON withdrawal_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_status_created
  ON withdrawal_requests (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 9. game_settings (persistent per-game pause & payout/RTP scale controls)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game_settings (
  game_id       VARCHAR(40)  PRIMARY KEY,
  paused        BOOLEAN      NOT NULL DEFAULT false,
  payout_scale  NUMERIC(4,2) NOT NULL DEFAULT 1.00
                             CHECK (payout_scale >= 0.50 AND payout_scale <= 1.20),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 11. app_settings (PostgreSQL single source of truth for all admin configs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
  key         VARCHAR(100) PRIMARY KEY,
  value       JSONB        NOT NULL,
  updated_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 12. live_table_rounds (synchronized server-side timer rounds across users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS live_table_rounds (
  id           UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  game_key     VARCHAR(40)   NOT NULL,
  round_code   VARCHAR(40)   NOT NULL,
  status       VARCHAR(20)   NOT NULL DEFAULT 'BETTING'
                             CHECK (status IN ('BETTING', 'LOCKED', 'RESULT', 'SETTLED')),
  mode_used    VARCHAR(20)   NOT NULL DEFAULT 'AUTO_RNG',
  result_data  JSONB         NOT NULL DEFAULT '{}'::jsonb,
  ends_at      TIMESTAMPTZ   NOT NULL,
  settled      BOOLEAN       NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_table_rounds_key_created
  ON live_table_rounds (game_key, created_at DESC);

-- ---------------------------------------------------------------------------
-- 13. admin_audit_logs (tracks every admin timer/mode/override action)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  game_key    VARCHAR(40),
  action      VARCHAR(60)  NOT NULL,
  details     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  updated_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON admin_audit_logs (created_at DESC);

-- ---------------------------------------------------------------------------
-- 14. game_configs (Central 24-game persistent registry — single source of truth)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game_configs (
  game_id           VARCHAR(40)   PRIMARY KEY,
  title             VARCHAR(80)   NOT NULL,
  category          VARCHAR(30)   NOT NULL,
  status            VARCHAR(20)   NOT NULL DEFAULT 'LIVE'
                                  CHECK (status IN ('LIVE', 'MAINTENANCE')),
  min_bet           NUMERIC(12,2) NOT NULL DEFAULT 1.00 CHECK (min_bet > 0),
  max_bet           NUMERIC(12,2) NOT NULL DEFAULT 100000.00 CHECK (max_bet >= min_bet),
  payout_scale      NUMERIC(4,2)  NOT NULL DEFAULT 1.00
                                  CHECK (payout_scale >= 0.50 AND payout_scale <= 1.20),
  platform_fee_pct  NUMERIC(5,2)  NOT NULL DEFAULT 0.00
                                  CHECK (platform_fee_pct >= 0 AND platform_fee_pct <= 25),
  target_rtp        NUMERIC(5,2)  NOT NULL DEFAULT 92.00
                                  CHECK (target_rtp >= 50 AND target_rtp <= 98),
  result_mode       VARCHAR(20)   NOT NULL DEFAULT 'AUTO_RNG'
                                  CHECK (result_mode IN ('AUTO_RNG', 'HOUSE_EDGE', 'MANUAL')),
  updated_by        UUID          REFERENCES users(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 15. notifications (Personal & broadcast in-app reminders/alerts)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID          REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(160)  NOT NULL,
  message     TEXT          NOT NULL,
  type        VARCHAR(20)   NOT NULL DEFAULT 'reminder'
                            CHECK (type IN ('reminder', 'bonus', 'alert')),
  is_read     BOOLEAN       NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_broadcast_created
  ON notifications (created_at DESC)
  WHERE user_id IS NULL;

-- Per-user read receipts for broadcast notifications (user_id IS NULL)
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id UUID         NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notification_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 16. reminder_logs (Admin Reminder dispatch audit history)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reminder_logs (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  target_label  VARCHAR(180)  NOT NULL,
  user_id       UUID          REFERENCES users(id) ON DELETE SET NULL,
  broadcast_all BOOLEAN       NOT NULL DEFAULT false,
  title         VARCHAR(160)  NOT NULL,
  message       TEXT          NOT NULL,
  type          VARCHAR(20)   NOT NULL DEFAULT 'reminder',
  channels      JSONB         NOT NULL DEFAULT '{}'::jsonb,
  results       JSONB         NOT NULL DEFAULT '{}'::jsonb,
  sent_by       UUID          REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminder_logs_created
  ON reminder_logs (created_at DESC);

-- ---------------------------------------------------------------------------
-- 17. support_tickets & support_messages (In-App Support Chat / Ticket System)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_tickets (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject         VARCHAR(160)  NOT NULL,
  category        VARCHAR(30)   NOT NULL DEFAULT 'general'
                                CHECK (category IN ('deposit', 'withdrawal', 'game', 'account', 'general')),
  status          VARCHAR(20)   NOT NULL DEFAULT 'open'
                                CHECK (status IN ('open', 'answered', 'closed')),
  last_message_at TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user
  ON support_tickets (user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status
  ON support_tickets (status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
  id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id      UUID          NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_role    VARCHAR(10)   NOT NULL CHECK (sender_role IN ('user', 'admin')),
  sender_id      UUID          REFERENCES users(id) ON DELETE SET NULL,
  message        TEXT          NOT NULL DEFAULT '',
  screenshot_url TEXT,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket
  ON support_messages (ticket_id, created_at ASC);
