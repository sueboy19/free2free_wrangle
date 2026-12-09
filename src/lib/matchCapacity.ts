import { matchActivityField } from './promotions';

function matchesBuyOneGetOne(textSql: string) {
  // Keep separators after the offer so a date such as "買一送一 12/15" still has a boundary.
  let text = `replace(coalesce(${textSql}, ''), '　', ' ')`;
  for (const beforeGift of [' ', ',', '，', '杯', '件', '份', '瓶', '個', '个']) {
    text = `replace(${text}, '${beforeGift}送', '送')`;
  }
  const compact = `replace(replace(replace(${text}, ' 送', '送'), '買 ', '買'), '送 ', '送')`;
  const normalized = `replace(replace(${compact}, '１', '1'), '一', '1')`;
  const start = `instr(${normalized}, '買1送1')`;
  const following = `substr(${normalized} || '。', ${start} + 4, 1)`;
  // The trailing boundary distinguishes 買1送1 from offers such as 買1送10 or 買一送一百.
  return `(${start} > 0 AND instr('0123456789０１２３４５６７８９零〇二三四五六七八九兩十百千萬折', ${following}) = 0)`;
}

const metadata = matchActivityField('metadata', false);
const dealType = `json_extract(CASE WHEN json_valid(${metadata}) THEN ${metadata} ELSE '{}' END, '$.deal_type')`;

export const BUY_ONE_GET_ONE_SQL = `(${matchesBuyOneGetOne(dealType)}
  OR ${matchesBuyOneGetOne(matchActivityField('title', false))})`;

export const MATCH_IS_FULL_SQL = `(${BUY_ONE_GET_ONE_SQL} AND EXISTS (
  SELECT 1 FROM match_participants approved
  WHERE approved.match_id = m.id AND approved.status = 'approved' AND approved.user_id <> m.organizer_id
))`;
