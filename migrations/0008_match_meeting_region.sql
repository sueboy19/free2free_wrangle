ALTER TABLE matches ADD COLUMN meeting_city TEXT;
ALTER TABLE matches ADD COLUMN meeting_district TEXT
  CHECK ((meeting_city IS NULL) = (meeting_district IS NULL));

CREATE INDEX idx_matches_open_meeting_region
  ON matches (meeting_city, meeting_district, match_time, id)
  WHERE status = 'open';
