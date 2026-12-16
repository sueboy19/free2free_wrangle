export type CaseKind = 'review' | 'dispute';
export type CaseStatus = 'open' | 'resolved';
export type ModerationAction = 'keep' | 'hide' | 'restore' | 'resolve';

export const caseLabels: Record<CaseKind, string> = { review: '評價檢舉', dispute: '揪團爭議' };
export const actionLabels: Record<ModerationAction, string> = {
  keep: '保留評價', hide: '隱藏評價', restore: '恢復評價', resolve: '結案',
};

export interface DisputePartner { id: number; name: string }

export interface ModerationCase {
  automated?: number;
  id: number;
  kind: CaseKind;
  status: CaseStatus;
  match_title: string;
  created_at: string;
}

export interface CaseReview {
  id: number;
  score: number;
  comment: string | null;
  hidden: 0 | 1;
  reviewer_name: string;
  reviewee_name: string;
}

export interface ModerationCaseDetail extends ModerationCase {
  match_id: number;
  match_status: string;
  organizer_id: number;
  reporter_id: number;
  reporter_name: string;
  reporter_participation: string | null;
  counterpart_id: number;
  counterpart_name: string;
  counterpart_participation: string | null;
  reason: string;
  version: number;
  reviews: CaseReview[];
  history: { id: number; review_id: number | null; action: ModerationAction; note: string; created_at: string; admin_name: string }[];
}

export interface ModerationNotice {
  id: number;
  kind: CaseKind;
  action: ModerationAction;
  match_id: number;
  match_title: string;
  note: string;
  created_at: string;
  is_read: 0 | 1;
}

export interface ModerationPage<T> { data: T[]; next_before: number | null }

const timestamp = new Intl.DateTimeFormat('zh-TW', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei',
});

export function formatModerationTime(value: string) {
  const date = new Date(value.replace(' ', 'T') + (value.endsWith('Z') ? '' : 'Z'));
  return Number.isFinite(date.getTime()) ? timestamp.format(date) : '';
}
