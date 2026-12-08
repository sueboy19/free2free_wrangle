CREATE TABLE meeting_store_catalog_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand TEXT NOT NULL CHECK (brand IN ('7-11', 'familymart', 'chingshin', 'kebuke', 'macu', 'milksha', 'guiji', 'teamagic', '50lan', 'coco')),
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  UNIQUE (brand, city, district, name, address)
);

INSERT INTO meeting_store_catalog_next (id, brand, city, district, name, address)
SELECT id, brand, city, district, name, address FROM meeting_store_catalog;

UPDATE sqlite_sequence SET seq = max(seq, (SELECT seq FROM sqlite_sequence WHERE name = 'meeting_store_catalog'))
WHERE name = 'meeting_store_catalog_next' AND EXISTS (
  SELECT 1 FROM sqlite_sequence WHERE name = 'meeting_store_catalog'
);

INSERT INTO sqlite_sequence (name, seq)
SELECT 'meeting_store_catalog_next', seq FROM sqlite_sequence
WHERE name = 'meeting_store_catalog' AND NOT EXISTS (
  SELECT 1 FROM sqlite_sequence WHERE name = 'meeting_store_catalog_next'
);

DROP TABLE meeting_store_catalog;
ALTER TABLE meeting_store_catalog_next RENAME TO meeting_store_catalog;
