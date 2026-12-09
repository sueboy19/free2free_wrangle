export interface Match {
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

export function formatMeetingRegion(city?: string | null, district?: string | null) {
  if (!city) return '地區未標記';
  return district ? `${city} ${district}` : city;
}
