ALTER TABLE activities ADD COLUMN unpublished_by_admin INTEGER NOT NULL DEFAULT 0
  CHECK (unpublished_by_admin IN (0, 1));

-- Keep activities already disabled outside the feed off the public site.
UPDATE activities
SET unpublished_by_admin = 1
WHERE promotion_source IS NULL AND promotion_enabled = 0;
