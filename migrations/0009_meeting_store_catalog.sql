CREATE TABLE meeting_store_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand TEXT NOT NULL CHECK (brand IN ('7-11', 'familymart')),
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  UNIQUE (brand, city, district, name, address)
);
