ALTER TABLE user_farms ADD COLUMN reward_counts TEXT NOT NULL DEFAULT '{}';

ALTER TABLE user_farms ADD COLUMN title_id TEXT;

-- Preserve only the facts required for lifetime rewards. No names, comments or addresses.
CREATE TABLE farm_encounters (
  match_id INTEGER NOT NULL,
  host_id INTEGER NOT NULL,
  guest_id INTEGER NOT NULL,
  met_at INTEGER NOT NULL,
  brand TEXT,
  mutual INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, guest_id)
);

CREATE INDEX idx_farm_host ON farm_encounters (host_id, met_at);

CREATE INDEX idx_farm_guest ON farm_encounters (guest_id, met_at);

-- Use the original brand even if the promotion is subsequently edited.
CREATE VIEW farm_completed_pairs AS
SELECT m.id AS match_id, m.organizer_id AS host_id, p.user_id AS guest_id,
       CAST(strftime('%s', m.match_time) AS INTEGER) * 1000
         + CAST(substr(strftime('%f', m.match_time), 4) AS INTEGER) AS met_at,
       CASE WHEN json_valid(m.activity_snapshot)
         THEN json_extract(m.activity_snapshot, '$.store_brand') ELSE a.store_brand END AS brand
FROM matches m JOIN match_participants p ON p.match_id = m.id
JOIN activities a ON a.id = m.activity_id
WHERE m.status = 'completed' AND p.status = 'approved'
  AND p.user_id <> m.organizer_id AND julianday(m.match_time) IS NOT NULL;

CREATE TRIGGER farm_on_completion AFTER UPDATE OF status ON matches
WHEN NEW.status = 'completed' AND OLD.status = 'open'
BEGIN
  INSERT OR IGNORE INTO farm_encounters (match_id, host_id, guest_id, met_at, brand)
    SELECT match_id, host_id, guest_id, met_at, brand FROM farm_completed_pairs WHERE match_id = NEW.id;
END;

CREATE TRIGGER farm_on_mutual_review AFTER INSERT ON reviews
WHEN EXISTS (SELECT 1 FROM reviews WHERE match_id = NEW.match_id
  AND reviewer_id = NEW.reviewee_id AND reviewee_id = NEW.reviewer_id)
BEGIN
  UPDATE farm_encounters SET mutual = 1
  WHERE match_id = NEW.match_id AND mutual = 0
    AND ((host_id = NEW.reviewer_id AND guest_id = NEW.reviewee_id)
      OR (guest_id = NEW.reviewer_id AND host_id = NEW.reviewee_id));
END;

INSERT OR IGNORE INTO farm_encounters (match_id, host_id, guest_id, met_at, brand, mutual)
SELECT p.match_id, p.host_id, p.guest_id, p.met_at, p.brand,
       EXISTS (SELECT 1 FROM reviews WHERE match_id = p.match_id AND reviewer_id = p.host_id AND reviewee_id = p.guest_id)
       AND EXISTS (SELECT 1 FROM reviews WHERE match_id = p.match_id AND reviewer_id = p.guest_id AND reviewee_id = p.host_id)
FROM farm_completed_pairs p;
