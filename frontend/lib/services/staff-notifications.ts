import { request } from './api';
import type { StaffNotificationListResponse, StaffNotificationResponse } from '../types/staff-notification';

export function getStaffNotifications(): Promise<StaffNotificationListResponse> {
  return request<StaffNotificationListResponse>('/me/notifications');
}

export function markStaffNotificationRead(id: number): Promise<StaffNotificationResponse> {
  return request<StaffNotificationResponse>(`/me/notifications/${id}/read`, { method: 'PATCH' });
}
