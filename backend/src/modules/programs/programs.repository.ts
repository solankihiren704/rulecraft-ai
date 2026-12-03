import { prisma } from '@/config/prisma'
import type { CreateProgramInput, UpdateProgramInput } from './programs.validators'

export function list(filters: { departmentId?: string; search?: string }) {
  return prisma.program.findMany({
    where: {
      departmentId: filters.departmentId,
      name: filters.search ? { contains: filters.search, mode: 'insensitive' } : undefined,
    },
    orderBy: { name: 'asc' },
  })
}

export function findById(id: string) {
  return prisma.program.findUnique({ where: { id } })
}

export function findByCode(code: string) {
  return prisma.program.findUnique({ where: { code } })
}

export function create(data: CreateProgramInput) {
  return prisma.program.create({ data })
}

export function update(id: string, data: UpdateProgramInput) {
  return prisma.program.update({ where: { id }, data })
}

export function remove(id: string) {
  return prisma.program.delete({ where: { id } })
}

export function findManyByCodes(codes: string[]) {
  return prisma.program.findMany({ where: { code: { in: codes } } })
}

export function listWithDepartmentName(filters: { departmentId?: string }) {
  return prisma.program.findMany({
    where: { departmentId: filters.departmentId },
    include: { department: { select: { name: true } } },
    orderBy: { name: 'asc' },
  })
}

export function listWithAcademicStructure(filters: { departmentId?: string; programId?: string }) {
  return prisma.program.findMany({
    where: {
      id: filters.programId,
      departmentId: filters.departmentId,
    },
    include: {
      department: { select: { id: true, name: true, code: true } },
      semesters: {
        include: {
          subjects: {
            orderBy: { code: 'asc' },
          },
        },
        orderBy: [{ year: 'asc' }, { name: 'asc' }],
      },
    },
    orderBy: [{ department: { name: 'asc' } }, { name: 'asc' }],
  })
}

export function countChildren(programId: string) {
  return Promise.all([
    prisma.semester.count({ where: { programId } }),
    prisma.student.count({ where: { programId } }),
    prisma.regulation.count({ where: { programId } }),
  ])
}
