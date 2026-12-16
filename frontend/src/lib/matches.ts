import type { Completion, HostCredit } from '../../../shared/hostCredit';

export interface Match {
  host_credit?: HostCredit;
  completion?: Completion;
  id: number;
  activity_id: number;
  organizer_id: number;
  match_time: string;
  status: string;
  is_full?: boolean;
  participation_status?: string | null;
  pending_review_count?: number;
  meeting_city?: string | null;
  meeting_district?: string | null;
  activity?: {
    id: number;
    title: string;
    target_count: number;
    store_brand?: string | null;
    promotion_ends_at?: string | null;
    metadata?: string | null;
    description?: string;
    location?: {
      id: number;
      name: string;
      address?: string;
      latitude?: number;
      longitude?: number;
    };
    created_by?: number;
  };
  organizer?: {
    id: number;
    name: string;
  };
}

export interface VisibleMatchReview {
  id: number;
  hidden: false;
  score: number;
  comment: string | null;
}

export type MatchReview = VisibleMatchReview | { id: number; hidden: true };

export interface ReviewPartner {
  id: number;
  name: string;
  sent: MatchReview | null;
  received: MatchReview | null;
}

export interface MatchQuery {
  limit?: number;
  exclude_unpublished_activity?: boolean;
  q?: string;
  meeting_city?: string;
  meeting_district?: string;
  date?: string;
  cursor?: string;
}

export interface MeetingStore {
  name: string;
  address: string;
}

const matchTimeFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatMatchTime(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? matchTimeFormat.format(time) : '未設定';
}

export function formatMeetingRegion(city?: string | null, district?: string | null) {
  if (!city) return '地區未標記';
  return district ? `${city} ${district}` : city;
}
