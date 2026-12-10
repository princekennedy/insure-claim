export interface StaffNotificationResponse {
  id: number;
  notificationType: 'GARAGE_FEEDBACK_RECEIVED';
  title: string;
  message: string;
  targetUrl: string;
  createdAt: string;
  readAt: string | null;
}

export interface StaffNotificationListResponse {
  content: StaffNotificationResponse[];
  unreadCount: number;
}
