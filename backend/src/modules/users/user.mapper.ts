import type { Department, Student, User } from '@prisma/client'
import type { AuthUser } from '@/types'

type UserWithRelations = User & { department: Department | null; student?: Pick<Student, 'id'> | null }

/**
 * user.mapper.ts
 * The one place a Prisma User row becomes the API's AuthUser shape.
 * Never leaks passwordHash or tokenVersion — every controller returns
 * through this instead of `res.json(user)`.
 */
const HONORIFICS = new Set(['dr', 'dr.', 'prof', 'prof.', 'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.'])

export function computePersonInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0 && !HONORIFICS.has(p.toLowerCase()))
  if (parts.length === 0) return 'LJ'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function toAuthUser(user: UserWithRelations): AuthUser {
  const computedInitials = computePersonInitials(user.name)
  const stored = (user.avatarInitials || '').trim().toUpperCase()
  const avatarInitials = stored && stored !== 'U' && stored !== 'LJ' ? stored : computedInitials

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department?.name,
    departmentId: user.departmentId ?? undefined,
    departmentCode: user.department?.code,
    avatarInitials,
    isActive: user.isActive,
    lastActiveAt: user.updatedAt.toISOString(),
    ...(user.student ? { studentId: user.student.id } : {}),
  }
}
