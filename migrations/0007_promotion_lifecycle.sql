ALTER TABLE activities ADD COLUMN promotion_source TEXT;
ALTER TABLE activities ADD COLUMN promotion_external_id TEXT;
ALTER TABLE activities ADD COLUMN promotion_starts_at TEXT;
ALTER TABLE activities ADD COLUMN promotion_ends_at TEXT;
ALTER TABLE activities ADD COLUMN promotion_synced_at TEXT;
ALTER TABLE activities ADD COLUMN promotion_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE matches ADD COLUMN activity_snapshot TEXT;

-- Retain the activity already shown to participants before any import can update it.
UPDATE matches
SET activity_snapshot = (
  SELECT json_object('title', a.title, 'description', a.description,
                     'store_brand', a.store_brand, 'metadata', a.metadata,
                     'promotion_starts_at', a.promotion_starts_at, 'promotion_ends_at', a.promotion_ends_at)
  FROM activities a WHERE a.id = matches.activity_id AND a.store_brand IS NOT NULL
)
WHERE activity_id IN (SELECT id FROM activities WHERE store_brand IS NOT NULL);

-- Map legacy imported rows to the upstream IDs already stored in their metadata.
WITH legacy AS (
  SELECT id, store_brand,
         CASE WHEN json_valid(metadata) THEN json_extract(metadata, '$.external_id') END AS external_id
  FROM activities WHERE store_brand IS NOT NULL
),
ranked AS (
  SELECT id, CAST(external_id AS TEXT) AS stable_id,
         ROW_NUMBER() OVER (PARTITION BY store_brand, CAST(external_id AS TEXT) ORDER BY id) AS rank
  FROM legacy
  WHERE typeof(external_id) IN ('integer', 'text') AND CAST(external_id AS TEXT) <> ''
)
UPDATE activities
SET promotion_source = CASE WHEN ranked.rank = 1 THEN 'coffee-promo-api' END,
    promotion_external_id = CASE WHEN ranked.rank = 1 THEN ranked.stable_id END,
    promotion_enabled = CASE WHEN ranked.rank = 1 THEN 1 ELSE 0 END
FROM ranked WHERE activities.id = ranked.id;

CREATE UNIQUE INDEX idx_activities_promotion_identity
  ON activities (promotion_source, store_brand, promotion_external_id);

CREATE TABLE promotion_feed_sync (
  source TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  run_id TEXT NOT NULL
);
