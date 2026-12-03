import { prisma } from '@/config/prisma'
import { ApiError } from '@/middleware/errorHandler'
import { assertInScope } from '@/middleware/authorize'
import {
  getAllStoredMarksForStudent,
  getDivisionSubmissionRecord,
  type DivisionSubmissionStatus,
} from '@/modules/results/gradebook.store'
import type { Role } from '@/types'

interface CurrentUser {
  id: string
  role: Role
  departmentId: string | null
}

export interface FacultyAllocationRow {
  allocationId: string | null
  facultyId: string | null
  facultyName: string | null
  facultyEmail: string | null
  subjectId: string
  subjectCode: string
  subjectName: string
  credits: number
  semesterId: string
  semesterName: string
  semesterYear: number
  programId: string
  programCode: string
  programName: string
  departmentId: string
  departmentCode: string
  departmentName: string
  division: string
  studentCount: number
  enteredCount: number
  submissionStatus: DivisionSubmissionStatus
  submittedAt: string | null
  submittedBy: string | null
}

/**
 * Idempotently seeds default "Div A" faculty allocations if none exist yet,
 * assigning each subject to its department's primary faculty (or HOD) user so
 * existing 50 programs work out of the box with zero manual setup required.
 */
export async function ensureDefaultFacultyAllocations(): Promise<void> {
  const existingCount = await prisma.facultyAllocation.count()
  if (existingCount > 0) return

  const [subjects, staff] = await Promise.all([
    prisma.subject.findMany({
      include: {
        semester: {
          include: {
            program: { select: { departmentId: true } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: { in: ['faculty', 'hod'] }, isActive: true },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    }),
  ])

  const staffByDept = new Map<string, string>()
  // Prefer 'faculty' over 'hod' per department
  for (const u of staff) {
    if (!u.departmentId) continue
    if (u.role === 'faculty' && !staffByDept.has(u.departmentId)) {
      staffByDept.set(u.departmentId, u.id)
    }
  }
  for (const u of staff) {
    if (!u.departmentId) continue
    if (!staffByDept.has(u.departmentId)) {
      staffByDept.set(u.departmentId, u.id)
    }
  }

  const rows: { facultyId: string; subjectId: string; division: string }[] = []
  for (const sub of subjects) {
    const deptId = sub.semester.program.departmentId
    const facultyId = staffByDept.get(deptId)
    if (facultyId) {
      rows.push({ facultyId, subjectId: sub.id, division: 'Div A' })
    }
  }

  if (rows.length > 0) {
    await prisma.facultyAllocation.createMany({
      data: rows,
      skipDuplicates: true,
    })
  }
}

export async function listAllocations(
  filters: {
    departmentId?: string
    programId?: string
    semesterId?: string
    division?: string
  },
  user: CurrentUser,
) {
  await ensureDefaultFacultyAllocations()

  const isDeptScoped = (user.role === 'hod' || user.role === 'faculty') && user.departmentId
  if (isDeptScoped && filters.departmentId && filters.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access denied: You can only view allocations within your assigned department.')
  }

  const effectiveDeptId = isDeptScoped ? user.departmentId! : filters.departmentId

  const [subjects, students] = await Promise.all([
    prisma.subject.findMany({
      where: {
        semesterId: filters.semesterId || undefined,
        semester: {
          programId: filters.programId || undefined,
          program: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
        },
      },
      include: {
        semester: {
          include: {
            program: {
              include: { department: true },
            },
          },
        },
        allocations: {
          include: {
            faculty: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: [
        { semester: { program: { name: 'asc' } } },
        { semester: { year: 'asc' } },
        { code: 'asc' },
      ],
    }),
    prisma.student.findMany({
      where: {
        programId: filters.programId || undefined,
        program: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
      },
      select: { id: true, studentId: true, programId: true, year: true, division: true },
    }),
  ])

  // Index students by programId + division
  const studentsByProg = new Map<string, typeof students>()
  for (const s of students) {
    const list = studentsByProg.get(s.programId) ?? []
    list.push(s)
    studentsByProg.set(s.programId, list)
  }

  // Preload marks per student for quick enteredCount lookup
  const marksByStuId = new Map<string, Record<string, unknown>>()
  for (const s of students) {
    marksByStuId.set(s.id, getAllStoredMarksForStudent(s.id, s.studentId))
  }

  const rows: FacultyAllocationRow[] = []

  for (const sub of subjects) {
    const prog = sub.semester.program
    const progStudents = studentsByProg.get(prog.id) ?? []
    const yearStudents = progStudents.filter((s) => s.year === sub.semester.year)
    const cohort = yearStudents.length > 0 ? yearStudents : progStudents

    const divisionSet = new Set<string>(['Div A'])
    for (const s of cohort) {
      divisionSet.add(s.division || 'Div A')
    }
    for (const a of sub.allocations) {
      divisionSet.add(a.division || 'Div A')
    }

    const sortedDivisions = Array.from(divisionSet).sort()
    const targetDivisions =
      filters.division && filters.division !== 'all'
        ? sortedDivisions.filter((d) => d === filters.division)
        : sortedDivisions

    for (const div of targetDivisions) {
      const alloc = sub.allocations.find((a) => (a.division || 'Div A') === div) ?? null
      const divStudents = cohort.filter((s) => (s.division || 'Div A') === div)
      let enteredCount = 0
      const codeKey = sub.code.toUpperCase()
      for (const s of divStudents) {
        const m = marksByStuId.get(s.id)
        if (m && m[codeKey]) enteredCount++
      }

      const subRec = getDivisionSubmissionRecord(prog.id, sub.code, div)
      const submissionStatus: DivisionSubmissionStatus = subRec
        ? subRec.status
        : enteredCount > 0
          ? 'draft'
          : 'pending'

      rows.push({
        allocationId: alloc?.id ?? null,
        facultyId: alloc?.faculty.id ?? null,
        facultyName: alloc?.faculty.name ?? null,
        facultyEmail: alloc?.faculty.email ?? null,
        subjectId: sub.id,
        subjectCode: sub.code,
        subjectName: sub.name,
        credits: sub.credits,
        semesterId: sub.semester.id,
        semesterName: sub.semester.name,
        semesterYear: sub.semester.year,
        programId: prog.id,
        programCode: prog.code,
        programName: prog.name,
        departmentId: prog.department.id,
        departmentCode: prog.department.code,
        departmentName: prog.department.name,
        division: div,
        studentCount: divStudents.length,
        enteredCount,
        submissionStatus,
        submittedAt: subRec?.updatedAt ?? null,
        submittedBy: subRec?.updatedBy ?? null,
      })
    }
  }

  return rows
}

export async function listAssignableFaculty(departmentId: string | undefined, user: CurrentUser) {
  const isDeptScoped = (user.role === 'hod' || user.role === 'faculty') && user.departmentId
  const effectiveDeptId = isDeptScoped ? user.departmentId! : departmentId

  return prisma.user.findMany({
    where: {
      role: { in: ['faculty', 'hod'] },
      isActive: true,
      ...(effectiveDeptId ? { departmentId: effectiveDeptId } : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      departmentId: true,
      department: { select: { name: true, code: true } },
    },
    orderBy: [{ name: 'asc' }],
  })
}

export async function upsertAllocation(
  input: { subjectId: string; division: string; facultyId: string },
  user: CurrentUser,
) {
  const division = input.division.trim() || 'Div A'

  const [subject, faculty] = await Promise.all([
    prisma.subject.findUnique({
      where: { id: input.subjectId },
      include: { semester: { include: { program: true } } },
    }),
    prisma.user.findUnique({ where: { id: input.facultyId } }),
  ])

  if (!subject) throw new ApiError(404, 'Subject not found.')
  if (!faculty || !faculty.isActive || !['faculty', 'hod', 'super_admin', 'registrar'].includes(faculty.role)) {
    throw new ApiError(400, 'Select an active faculty or HOD user.')
  }

  if (user.role === 'hod') {
    assertInScope(user, subject.semester.program.departmentId)
  }

  const saved = await prisma.facultyAllocation.upsert({
    where: { subjectId_division: { subjectId: input.subjectId, division } },
    update: { facultyId: input.facultyId },
    create: { subjectId: input.subjectId, division, facultyId: input.facultyId },
    include: {
      faculty: { select: { id: true, name: true, email: true } },
    },
  })

  return {
    id: saved.id,
    subjectId: saved.subjectId,
    division: saved.division,
    facultyId: saved.facultyId,
    facultyName: saved.faculty.name,
    facultyEmail: saved.faculty.email,
  }
}

export async function removeAllocation(id: string, user: CurrentUser) {
  const existing = await prisma.facultyAllocation.findUnique({
    where: { id },
    include: { subject: { include: { semester: { include: { program: true } } } } },
  })
  if (!existing) throw new ApiError(404, 'Allocation not found.')
  if (user.role === 'hod') {
    assertInScope(user, existing.subject.semester.program.departmentId)
  }
  await prisma.facultyAllocation.delete({ where: { id } })
}
