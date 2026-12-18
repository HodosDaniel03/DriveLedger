-- DriveLedger v3.0 | Initial Cloudflare D1 SQLite Schema Migration
-- Supports Official Regulatory Telemetry (NHTSA, EPA, UK DVSA MOT, EU Safety Gate),
-- Passwordless Digital Garage, Service Logs, Smart Hybrid Give-to-Get Community Invoices,
-- and Deduplicated Event-Driven Email Alerts.

CREATE TABLE IF NOT EXISTS gov_vehicle_telemetry (
  id TEXT PRIMARY KEY,
  preset_id TEXT NOT NULL,
  source_authority TEXT NOT NULL,
  region TEXT NOT NULL,
  recall_count INTEGER NOT NULL DEFAULT 0,
  complaint_count INTEGER NOT NULL DEFAULT 0,
  mot_pass_rate_pct REAL,
  top_failure_categories_json TEXT,
  payload_json TEXT NOT NULL,
  synced_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_gov_preset_region ON gov_vehicle_telemetry(preset_id, region);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  auth_provider TEXT NOT NULL DEFAULT 'magic_link',
  preferred_region TEXT NOT NULL DEFAULT 'EU',
  has_contributed_invoice INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS magic_link_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  garage_snapshot_json TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS garage_vehicles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preset_id TEXT NOT NULL,
  engine_code TEXT,
  vin_or_reg TEXT,
  region TEXT NOT NULL,
  purchase_price_local REAL,
  current_odometer_km INTEGER NOT NULL,
  annual_distance_km INTEGER NOT NULL DEFAULT 15000,
  urban_share_pct INTEGER NOT NULL DEFAULT 45,
  inspection_due_date TEXT,
  insurance_renewal_date TEXT,
  public_share_slug TEXT UNIQUE,
  alerts_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_garage_user ON garage_vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_garage_alerts ON garage_vehicles(alerts_enabled, inspection_due_date, insurance_renewal_date);

CREATE TABLE IF NOT EXISTS service_logs (
  id TEXT PRIMARY KEY,
  garage_vehicle_id TEXT NOT NULL REFERENCES garage_vehicles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  assembly_id TEXT,
  workshop_tier TEXT NOT NULL DEFAULT 'independent',
  amount_local REAL NOT NULL,
  currency_code TEXT NOT NULL,
  odometer_km INTEGER NOT NULL,
  service_date TEXT NOT NULL,
  notes TEXT,
  receipt_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS community_invoices (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  submitter_fingerprint_hash TEXT,
  preset_id TEXT NOT NULL,
  engine_code TEXT,
  region TEXT NOT NULL,
  assembly_id TEXT NOT NULL,
  workshop_tier TEXT NOT NULL,
  parts_amount_local REAL,
  labor_amount_local REAL,
  amount_local REAL NOT NULL,
  currency_code TEXT NOT NULL,
  amount_usd_norm REAL NOT NULL,
  odometer_km INTEGER NOT NULL,
  repair_year INTEGER NOT NULL,
  diy_difficulty INTEGER,
  is_verified_receipt INTEGER NOT NULL DEFAULT 0,
  is_outlier_quarantined INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_invoices_lookup ON community_invoices(preset_id, assembly_id, is_outlier_quarantined);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id TEXT PRIMARY KEY,
  garage_vehicle_id TEXT NOT NULL REFERENCES garage_vehicles(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  reference_key TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(garage_vehicle_id, alert_type, reference_key)
);
