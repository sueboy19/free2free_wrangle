-- Existing completed matches keep their original rewards, but cannot confer verified credit.
ALTER TABLE matches ADD COLUMN host_confirmed_at INTEGER;

ALTER TABLE matches ADD COLUMN completion_invalid INTEGER NOT NULL DEFAULT 0;

ALTER TABLE match_participants ADD COLUMN confirmed_at INTEGER;

ALTER TABLE farm_encounters ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;

ALTER TABLE moderation_actions ADD COLUMN invalidate_match INTEGER NOT NULL DEFAULT 0;

DROP TRIGGER farm_on_completion;

CREATE VIEW farm_verified_pairs AS
SELECT p.* FROM farm_completed_pairs p
JOIN matches m ON m.id = p.match_id
JOIN match_participants a ON a.match_id = p.match_id AND a.user_id = p.guest_id
WHERE m.completion_invalid = 0 AND m.host_confirmed_at >= p.met_at AND a.confirmed_at >= p.met_at;

CREATE TRIGGER farm_on_completion AFTER UPDATE OF status ON matches
WHEN NEW.status = 'completed' AND OLD.status = 'open'
BEGIN
  INSERT OR IGNORE INTO farm_encounters (match_id, host_id, guest_id, met_at, brand, verified)
    SELECT match_id, host_id, guest_id, met_at, brand, 1 FROM farm_verified_pairs WHERE match_id = NEW.id;
END;

-- In a group, additional approved guests may confirm after the first pair has finished.
CREATE TRIGGER farm_on_late_confirmation AFTER UPDATE OF confirmed_at ON match_participants
WHEN NEW.confirmed_at IS NOT NULL AND OLD.confirmed_at IS NULL
BEGIN
  INSERT OR IGNORE INTO farm_encounters (match_id, host_id, guest_id, met_at, brand, verified)
    SELECT match_id, host_id, guest_id, met_at, brand, 1 FROM farm_verified_pairs
    WHERE match_id = NEW.match_id AND guest_id = NEW.user_id;
END;

CREATE TRIGGER invalidate_completion AFTER INSERT ON moderation_actions
WHEN NEW.invalidate_match = 1
BEGIN
  UPDATE matches SET completion_invalid = 1, status = CASE WHEN status = 'open' THEN 'cancelled' ELSE status END
    WHERE id = (SELECT match_id FROM moderation_cases WHERE id = NEW.case_id AND kind = 'dispute');
  UPDATE user_farms SET version = version + 1 WHERE user_id IN (
    SELECT host_id FROM farm_encounters WHERE match_id = (SELECT match_id FROM moderation_cases WHERE id = NEW.case_id)
    UNION SELECT guest_id FROM farm_encounters WHERE match_id = (SELECT match_id FROM moderation_cases WHERE id = NEW.case_id)
  );
END;

CREATE VIEW valid_farm_encounters AS
SELECT e.* FROM farm_encounters e WHERE NOT EXISTS (
  SELECT 1 FROM matches m WHERE m.id = e.match_id AND m.completion_invalid = 1
);

CREATE INDEX idx_verified_host ON farm_encounters (host_id, verified, match_id);

CREATE INDEX idx_host_reviews ON reviews (reviewee_id, match_id, reviewer_id, hidden);

CREATE VIEW host_credit AS
SELECT e.host_id, count(DISTINCT e.match_id) AS successful, count(DISTINCT e.guest_id) AS partners,
       round(avg(r.score), 1) AS rating, count(r.id) AS ratings
FROM valid_farm_encounters e
LEFT JOIN reviews r ON r.match_id = e.match_id AND r.reviewee_id = e.host_id
  AND r.reviewer_id = e.guest_id AND r.hidden = 0
WHERE e.verified = 1 GROUP BY e.host_id;
