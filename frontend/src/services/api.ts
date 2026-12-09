import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import type { Match, MatchQuery, MeetingStore, VisibleMatchReview } from '@/lib/matches';
import type { CaseStatus, ModerationAction, ModerationCase, ModerationCaseDetail, ModerationNotice, ModerationPage } from '@/lib/moderation';
import { useToast } from 'vue-toastification';
import type { MeetingStoreBrand } from '../../../shared/meetingStoreBrands';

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
    // 從 localStorage 獲取 token
    const token = localStorage.getItem('auth_token');
    if (token) {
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
  promotion_ends_at?: string | null;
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
    if (apiError.status === 401 && localStorage.getItem('auth_token')) {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user');
      localStorage.removeItem('refresh_token');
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

export class ApiService {
  // 用戶認證相關
  static async loginWithFacebook() {
    return apiClient.get('/auth/facebook');
  }

  static async getProfile() {
    return apiClient.get('/profile');
  }

  static async logout() {
    return apiClient.get('/logout');
  }

  // 配對活動管理
  static async getActivities(available = false) {
    return apiClient.get<{ data: Activity[] }>('/activities', { params: available ? { available: true } : undefined });
  }

  static async getAdminActivities() {
    return apiClient.get<{ data: Activity[] }>('/admin/activities');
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
    return apiClient.get('/locations');
  }

  static async getAdminLocations() {
    return apiClient.get<{ data: ManagedLocation[]; total: number }>('/admin/locations');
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

  // 配對相關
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

  static async completeMatch(id: number) {
    return apiClient.put(`/matches/${id}/status`, { status: 'completed' });
  }

  static async getMyMatches() {
    return apiClient.get('/user/matches', { params: { status: 'all' } });
  }

  static async getMatchDetails(id: number, signal?: AbortSignal) {
    return apiClient.get(`/matches/${id}`, { signal });
  }

  static async getMatchParticipants(id: number, signal?: AbortSignal) {
    return apiClient.get(`/matches/${id}/participants`, { signal });
  }

  // 開局者功能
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

  static decideModerationCase(id: number, decision: { action: ModerationAction; version: number; note: string; review_id?: number }) {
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
    return apiClient.get<{ data: CoffeePromotion[] }>('/promotions');
  }

  static async importCoffeePromotions() {
    return apiClient.post('/admin/import-coffee-promotions', undefined, { timeout: 30000 });
  }
}

export { apiClient };
export default ApiService;
