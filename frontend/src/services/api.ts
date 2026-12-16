import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import type { Match, MatchQuery, MeetingStore, VisibleMatchReview } from '@/lib/matches';
import type { CaseStatus, ModerationAction, ModerationCase, ModerationCaseDetail, ModerationNotice, ModerationPage } from '@/lib/moderation';
import { useToast } from 'vue-toastification';
import { clearLogin } from '@/lib/loginSession';
import type { MeetingStoreBrand } from '../../../shared/meetingStoreBrands';
import type { FarmAction, FarmState } from '../../../shared/coffeeFarm';
import type { BoardMetric, BoardScope, Leaderboard } from '../../../shared/farmEvents';
import type { AchievementId } from '../../../shared/farmCollection';
import type { DecorId } from '../../../shared/farmDecor';
import type { Grove, TreeAction, TreeInput } from '../../../shared/friendTrees';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';
// 移除結尾的斜線以避免雙斜線問題
const cleanBaseURL = baseURL.replace(/\/+$/, '');

// 創建 API 客戶端實例
const apiClient: AxiosInstance = axios.create({
  baseURL: cleanBaseURL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 請求攔截器
apiClient.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('auth_token');
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

export interface ActivityIdentity {
  id: number;
  title: string;
  store_brand?: string | null;
  metadata?: string | null;
  promotion_starts_at?: string | null;
  promotion_ends_at?: string | null;
}

export interface ManagedLocation {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  city: string | null;
  district: string | null;
}

export interface CatalogMeetingStore extends MeetingStore {
  id: number;
  brand: MeetingStoreBrand;
  city: string;
  district: string;
}

export interface Activity extends ActivityIdentity {
  target_count: number;
  unpublished_by_admin?: 0 | 1;
  description?: string | null;
  location_name?: string | null;
  location_address?: string | null;
  created_by?: number | null;
  creator_name?: string | null;
}

export interface CoffeePromotion extends ActivityIdentity {
  store_brand: string;
  metadata: string | null;
  promotion_ends_at: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly participationStatus?: string | null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function responseError(response: AxiosResponse): ApiError {
  const { data, status } = response;
  if (status === 429) {
    const delay = Number(response.headers['retry-after']);
    const wait = Number.isSafeInteger(delay) && delay > 0 ? delay + ' 秒後' : '稍後';
    return new ApiError('操作太頻繁，請在' + wait + '再試', status, 'RATE_LIMITED');
  }
  const message = typeof data?.error === 'string' ? data.error
    : typeof data?.message === 'string' ? data.message : '操作失敗，請重試';
  return new ApiError(message, status, data?.code || 'REQUEST_FAILED', data?.participation_status);
}

apiClient.interceptors.response.use(
  (response) => {
    if (typeof response.data?.error === 'string') throw responseError(response);
    return response;
  },
  (error: unknown) => {
    if (axios.isCancel(error)) throw error;
    if (!axios.isAxiosError(error) || !error.response) {
      throw new ApiError('無法連線，請稍後再試', 0, 'NETWORK_ERROR');
    }

    const apiError = responseError(error.response);
    const current = sessionStorage.getItem('auth_token');
    if (apiError.status === 401 && current && error.config?.headers.Authorization === 'Bearer ' + current) {
      clearLogin();
      useToast().error('登入已過期，請重新登入');
      const { pathname } = window.location;
      const redirect = /^\/matches\/\d+\/?$/.test(pathname)
        ? '?' + new URLSearchParams({ redirect: pathname })
        : '';
      window.location.assign('/login' + redirect);
    }
    throw apiError;
  }
);

export interface MatchSummary { hosted: number; joined: number; completed: number; history: number }

// Existing selectors and sorting use the complete collection.
// Fetch bounded pages in order, aborting if the server repeats a cursor.
async function collectPages<T>(url: string, params: Record<string, string | boolean> = {}) {
  type Page = { data: T[]; next_cursor?: string; total?: number; summary?: MatchSummary };
  const first = await apiClient.get<Page>(url, { params });
  const seen = new Set<string>();
  let cursor = first.data.next_cursor;
  while (cursor) {
    if (seen.has(cursor)) throw new Error('分頁資料異常，請重新整理');
    seen.add(cursor);
    const next = await apiClient.get<Page>(url, { params: { ...params, cursor } });
    first.data.data.push(...next.data.data);
    cursor = next.data.next_cursor;
  }
  delete first.data.next_cursor;
  return first;
}

export interface FarmOptions {
  title?: AchievementId | null;
  startsAt?: number;
  item?: DecorId;
  price?: number;
}

export class ApiService {
  static getLeaderboard(metric: BoardMetric, scope: BoardScope) {
    return apiClient.get<{ data: Leaderboard }>('/farm/leaderboard', { params: { metric, scope } });
  }

  static getTrees() {
    return apiClient.get<{ data: Grove }>('/farm/trees');
  }

  static changeTree(partner: number, action: TreeAction, input: TreeInput) {
    return apiClient.post<{ data: Grove; credited: number; repaid: number }>(`/farm/trees/${partner}/${action}`, input);
  }

  static getFarm() {
    return apiClient.get<{ data: FarmState }>('/farm');
  }

  static updateFarm(action: FarmAction, version: number, options: FarmOptions = {}) {
    return apiClient.post<{ data: FarmState }>('/farm/' + action, { version, ...options });
  }

  // 用戶認證相關
  static async getProfile() {
    return apiClient.get('/profile');
  }

  static async logout(access: string) {
    return apiClient.post('/auth/logout', {}, { headers: { Authorization: 'Bearer ' + access } });
  }

  // 揪團活動管理
  static async getActivities(available = false) {
    return collectPages<Activity>('/activities', available ? { available: true } : {});
  }

  static async getAdminActivities() {
    return collectPages<Activity>('/admin/activities');
  }

  static async getActivity(id: number) {
    return apiClient.get(`/activities/${id}`);
  }

  static async createActivity(activityData: any) {
    return apiClient.post('/admin/activities', activityData);
  }

  static async updateActivity(id: number, activityData: any) {
    return apiClient.put(`/admin/activities/${id}`, activityData);
  }

  static async setActivityPublication(id: number, published: boolean) {
    return apiClient.put<{ data: { id: number; published: boolean } }>(
      `/admin/activities/${id}/publication`, { published },
    );
  }

  static async deleteActivity(id: number) {
    return apiClient.delete<{ success: boolean }>(`/admin/activities/${id}`);
  }

  static async batchDeleteActivities(ids: number[]) {
    return apiClient.post<{ success: boolean; deleted: number }>('/admin/activities/batch-delete', { ids });
  }

  // 地點管理
  static async getLocations() {
    return collectPages<ManagedLocation>('/locations');
  }

  static async getAdminLocations() {
    return collectPages<ManagedLocation>('/admin/locations');
  }

  static async getLocation(id: number) {
    return apiClient.get(`/locations/${id}`);
  }

  static async createLocation(locationData: any) {
    return apiClient.post('/admin/locations', locationData);
  }

  static async updateLocation(
    id: number,
    locationData: Omit<ManagedLocation, 'id' | 'city' | 'district'> & { city: string; district: string },
  ) {
    return apiClient.put<{ data: ManagedLocation }>(`/admin/locations/${id}`, locationData);
  }

  static async deleteLocation(id: number) {
    return apiClient.delete(`/admin/locations/${id}`);
  }

  // 揪團相關
  static async getMatches(params?: MatchQuery, signal?: AbortSignal) {
    return apiClient.get<{ data: Match[]; next_cursor: string | null }>('/matches', { params, signal });
  }

  static async getMeetingStores(params: {
    brand: string;
    meeting_city: string;
    meeting_district: string;
    q?: string;
  }, signal: AbortSignal) {
    return apiClient.get<{ data: MeetingStore[] }>('/user/meeting-stores', { params, signal });
  }

  static async getMeetingStoreCatalog(params: {
    brand: string;
    meeting_city: string;
    meeting_district: string;
    q?: string;
  }, signal?: AbortSignal) {
    return apiClient.get<{ data: MeetingStore[] }>('/meeting-store-catalog', { params, signal });
  }

  static async getAdminMeetingStoreCatalog(params: {
    brand?: string;
    city?: string;
    district?: string;
    q?: string;
    page: number;
    limit: number;
  }, signal: AbortSignal) {
    return apiClient.get<{ data: CatalogMeetingStore[]; total: number }>('/admin/meeting-store-catalog', { params, signal });
  }

  static async addMeetingStoreToCatalog(store: Omit<CatalogMeetingStore, 'id'>) {
    return apiClient.post<{ data: CatalogMeetingStore }>('/admin/meeting-store-catalog', store);
  }

  static async createMatch(matchData: {
    activity_id: number;
    match_time: string;
    meeting_city: string;
    meeting_district: string;
    meeting_name?: string;
    meeting_address?: string;
  }) {
    return apiClient.post('/matches', matchData);
  }

  static async joinMatch(id: number) {
    return apiClient.post<{ data: { status: string } }>(`/matches/${id}/join`);
  }

  static async cancelMatch(id: number) {
    return apiClient.put(`/matches/${id}/status`, { status: 'cancelled' });
  }

  static async confirmMatch(id: number) {
    return apiClient.post(`/matches/${id}/confirm`);
  }

  static async completeMatch(id: number) {
    return apiClient.put(`/matches/${id}/status`, { status: 'completed' });
  }

  static getMyMatches() {
    return collectPages<Match>('/user/matches', { status: 'all', view: 'active' });
  }

  static getMatchPage(view: 'history' | 'profile', cursor?: string) {
    return apiClient.get<{data: Match[]; next_cursor?: string; summary?: MatchSummary}>('/user/matches', {
      params: { status: 'all', view, limit: view === 'profile' ? 5 : 20, cursor },
    });
  }

  static async getMatchDetails(id: number, signal?: AbortSignal) {
    return apiClient.get(`/matches/${id}`, { signal });
  }

  static async getMatchParticipants(id: number, signal?: AbortSignal) {
    return apiClient.get(`/matches/${id}/participants`, { signal });
  }

  // 主揪功能
  static async updateParticipantStatus(
    matchId: number,
    participantId: number,
    status: 'approved' | 'rejected' | 'withdrawn',
  ) {
    return apiClient.put(`/matches/${matchId}/participants/${participantId}`, { status });
  }

  // 評分功能
  static async createReview(matchId: number, reviewData: { reviewee_id: number; score: number; comment: string }) {
    return apiClient.post<{ data: Omit<VisibleMatchReview, 'hidden'> }>('/reviews', {
      ...reviewData, match_id: matchId,
    });
  }

  static reportReview(reviewId: number, reason: string) {
    return apiClient.post<{ data: { id: number } }>(`/reviews/${reviewId}/report`, { reason });
  }

  static reportDispute(matchId: number, counterpartId: number, reason: string) {
    return apiClient.post<{ data: { id: number } }>(`/matches/${matchId}/disputes`, { counterpart_id: counterpartId, reason });
  }

  static getModerationCases(status: CaseStatus, before?: number) {
    return apiClient.get<ModerationPage<ModerationCase>>('/admin/moderation/cases', { params: { status, before } });
  }

  static getModerationCase(id: number) {
    return apiClient.get<{ data: ModerationCaseDetail }>(`/admin/moderation/cases/${id}`);
  }

  static decideModerationCase(id: number, decision: { action: ModerationAction; version: number; note: string; review_id?: number; invalidate_match?: boolean }) {
    return apiClient.post(`/admin/moderation/cases/${id}/actions`, decision);
  }

  static getNotifications(before?: number) {
    return apiClient.get<ModerationPage<ModerationNotice>>('/notifications', { params: { before } });
  }

  static readNotification(id: number) {
    return apiClient.put(`/notifications/${id}/read`);
  }

  static async likeReview(reviewId: number) {
    return apiClient.post(`/reviews/${reviewId}/like`, { is_like: true });
  }

  static async dislikeReview(reviewId: number) {
    return apiClient.post(`/reviews/${reviewId}/like`, { is_like: false });
  }

  // 咖啡促銷相關
  static async getCoffeePromotions() {
    return collectPages<CoffeePromotion>('/promotions');
  }

  static async importCoffeePromotions() {
    return apiClient.post('/admin/import-coffee-promotions', undefined, { timeout: 30000 });
  }
}

export { apiClient };
export default ApiService;
