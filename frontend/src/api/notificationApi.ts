import axios from 'axios';
import { API_BASE_URL } from './baseUrl';

// Not read-cached: the bell polls on its own schedule and its refresh button must always be fresh.
const client = axios.create({ baseURL: `${API_BASE_URL}/notifications`, withCredentials: true });

export type NotificationKind = 'approval' | 'reminder' | 'message';
export type NotificationTone = 'info' | 'warn' | 'danger' | 'success';

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  detail: string;
  path: string;
  tone: NotificationTone;
  count: number | null;
  at: string | null;
}

export interface NotificationFeed {
  items: NotificationItem[];
  approvals: number;
  generatedAt: string;
}

export const notificationApi = {
  async feed(): Promise<NotificationFeed> {
    const response = await client.get<NotificationFeed>('');
    return response.data;
  },
};
