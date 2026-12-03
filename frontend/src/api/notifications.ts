import { apiClient } from './client'
import type { NotificationItem } from '@/types'

export async function list(): Promise<NotificationItem[]> {
  const res = await apiClient.get<{ success: true; data: NotificationItem[] }>('/notifications')
  return res.data.data
}

export async function markAllRead(): Promise<void> {
  await apiClient.patch('/notifications/read-all', {})
}

export async function markRead(id: string): Promise<void> {
  await apiClient.patch(`/notifications/${id}/read`, {})
}
