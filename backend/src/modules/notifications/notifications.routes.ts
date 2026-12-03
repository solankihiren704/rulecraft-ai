import { Router, type Request, type Response } from 'express'
import { authenticate } from '@/middleware/authenticate'
import { prisma } from '@/config/prisma'

export const notificationsRouter = Router()
notificationsRouter.use(authenticate)

function formatTimeAgo(date: Date): string {
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  const diffDay = Math.floor(diffHour / 24)
  return `${diffDay}d ago`
}

/**
 * GET /api/notifications
 * Retrieves real notifications for the authenticated user (or general broadcasts)
 */
notificationsRouter.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.id

  const notifications = await prisma.notification.findMany({
    where: {
      OR: [
        { recipientId: userId },
        { recipientId: null },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  })

  const mapped = notifications.map((n) => ({
    id: n.id,
    title: n.title,
    detail: n.detail,
    tone: n.tone,
    read: n.read,
    time: formatTimeAgo(n.createdAt),
    createdAt: n.createdAt.toISOString(),
  }))

  res.json({ success: true, data: mapped })
})

/**
 * PATCH /api/notifications/read-all
 * Mark all unread notifications for current user as read
 */
notificationsRouter.patch('/read-all', async (req: Request, res: Response) => {
  const userId = req.user!.id

  await prisma.notification.updateMany({
    where: {
      OR: [
        { recipientId: userId },
        { recipientId: null },
      ],
      read: false,
    },
    data: { read: true },
  })

  res.json({ success: true, message: 'All notifications marked as read.' })
})

/**
 * PATCH /api/notifications/:id/read
 * Mark single notification as read
 */
notificationsRouter.patch('/:id/read', async (req: Request, res: Response) => {
  const id = String(req.params.id)

  await prisma.notification.update({
    where: { id },
    data: { read: true },
  })

  res.json({ success: true })
})
