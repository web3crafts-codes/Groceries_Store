-- =====================================================================
-- Shared Master Product & Barcode Catalog Schema (`catalog`)
-- Run this once in Supabase SQL Editor, then add `catalog` to
-- Project Settings / Integrations -> Data API -> Exposed schemas.
-- Any project (Desi Kirana or future apps) can read/write this shared
-- product catalog by barcode.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS catalog;

CREATE TABLE IF NOT EXISTS catalog.products (
  id TEXT PRIMARY KEY,
  barcode TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT DEFAULT '',
  category_name TEXT DEFAULT 'Daily Groceries & Cooking',
  unit TEXT DEFAULT '1 pack',
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  mrp NUMERIC(10, 2),
  image_url TEXT DEFAULT '',
  description TEXT DEFAULT '',
  source TEXT DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_products_barcode ON catalog.products (barcode);

ALTER TABLE catalog.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public catalog read" ON catalog.products;
CREATE POLICY "Public catalog read" ON catalog.products
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated catalog write" ON catalog.products;
CREATE POLICY "Authenticated catalog write" ON catalog.products
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA catalog TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA catalog TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA catalog TO postgres, anon, authenticated, service_role;
