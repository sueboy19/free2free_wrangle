export interface Match {
  id: number;
  activity_id: number;
  organizer_id: number;
  match_time: string;
  status: string;
  participation_status?: string | null;
  activity?: {
    id: number;
    title: string;
    target_count: number;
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

export interface MatchQuery {
  limit?: number;
  q?: string;
  location_id?: string;
  date?: string;
  cursor?: string;
}
