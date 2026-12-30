-- ============================================================================
-- Migration 003: Manual UPI / QR Deposit & Withdrawal System
-- Safe to run on an existing PostgreSQL database.
-- ============================================================================

BEGIN;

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

COMMIT;
