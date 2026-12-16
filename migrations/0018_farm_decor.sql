-- A single versioned farm update covers the wallet, ownership and visible items.
ALTER TABLE user_farms ADD COLUMN decor TEXT NOT NULL DEFAULT '{"owned":[],"placed":{}}';
