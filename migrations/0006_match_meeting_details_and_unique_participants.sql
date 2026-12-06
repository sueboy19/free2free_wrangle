ALTER TABLE matches ADD COLUMN meeting_name TEXT;
ALTER TABLE matches ADD COLUMN meeting_address TEXT;

-- The old web form submitted Taipei wall time without an offset.
UPDATE matches
SET match_time = strftime('%Y-%m-%dT%H:%M:%fZ', match_time, '-8 hours')
WHERE instr(match_time, 'T') = 11
  AND upper(substr(match_time, -1)) <> 'Z'
  AND instr(substr(match_time, 12), '+') = 0
  AND instr(substr(match_time, 12), '-') = 0
  AND julianday(match_time) IS NOT NULL;

UPDATE matches
SET match_time = strftime('%Y-%m-%dT%H:%M:%fZ', match_time)
WHERE julianday(match_time) IS NOT NULL;

-- Keep an approved application ahead of rejected or pending duplicates.
DELETE FROM match_participants
WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY match_id, user_id
      ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, id DESC
    ) AS duplicate_rank
    FROM match_participants
  )
  WHERE duplicate_rank > 1
);

CREATE UNIQUE INDEX idx_match_participants_match_user ON match_participants (match_id, user_id);
