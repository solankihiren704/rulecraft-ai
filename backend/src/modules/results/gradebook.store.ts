import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import ExcelJS from 'exceljs'
import { prisma } from '@/config/prisma'
import { ApiError } from '@/middleware/errorHandler'
import { calculateSgpa, calculatePercentage, calculateCumulativeCgpa } from '@/utils/math'
import { invalidateRankingsCache } from './results.ranks.cache'
import type { Role } from '@/types'

export type GradeStatus = 'passed' | 'passed_with_grace' | 'failed' | 'pending'

export interface GradebookEntry {
  studentId: string
  studentCode: string
  studentName: string
  email?: string
  subjectCode: string
  subjectName: string
  internalMarks: number // max 30
  midSemMarks: number // max 20
  endSemMarks: number // max 50
  totalMarks: number // max 100
  grade: string
  gradePoints: number
  status: GradeStatus
  graceMarksApplied?: number
  marksEntered?: boolean
  attendance?: number
  updatedAt: string
  updatedBy: string
}

export interface SaveGradebookInput {
  programId?: string
  semesterId?: string
  subjectCode: string
  subjectName?: string
  division?: string
  entries: {
    studentId: string
    internalMarks: number
    midSemMarks: number
    endSemMarks: number
    graceMarksApplied?: number
    marksEntered?: boolean
  }[]
  submitForModeration?: boolean
}

export type DivisionSubmissionStatus = 'pending' | 'draft' | 'submitted'

export interface DivisionSubmissionRecord {
  key: string
  programId: string
  subjectCode: string
  division: string
  status: 'draft' | 'submitted'
  updatedAt: string
  updatedBy: string
  savedCount: number
}

function resolveDataDir(): string {
  const direct = path.resolve(process.cwd(), 'data')
  const nested = path.resolve(process.cwd(), 'backend', 'data')
  if (fs.existsSync(direct) || !fs.existsSync(path.resolve(process.cwd(), 'backend'))) {
    return direct
  }
  return nested
}

function getMarksFilePath(): string {
  return path.join(resolveDataDir(), 'gradebook_marks.json')
}

function getSubmissionsFilePath(): string {
  return path.join(resolveDataDir(), 'gradebook_submissions.json')
}

function ensureStorage(): void {
  const dataDir = resolveDataDir()
  const marksFile = getMarksFilePath()
  const subFile = getSubmissionsFilePath()
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }
  if (!fs.existsSync(marksFile)) {
    fs.writeFileSync(marksFile, JSON.stringify({}, null, 2), 'utf-8')
  }
  if (!fs.existsSync(subFile)) {
    fs.writeFileSync(subFile, JSON.stringify({}, null, 2), 'utf-8')
  }
}

export function readSubmissionStore(): Record<string, DivisionSubmissionRecord> {
  ensureStorage()
  try {
    return JSON.parse(fs.readFileSync(getSubmissionsFilePath(), 'utf-8')) as Record<string, DivisionSubmissionRecord>
  } catch {
    return {}
  }
}

function writeSubmissionStore(data: Record<string, DivisionSubmissionRecord>): void {
  ensureStorage()
  fs.writeFileSync(getSubmissionsFilePath(), JSON.stringify(data, null, 2), 'utf-8')
}

function submissionKey(programId: string, subjectCode: string, division: string): string {
  return `${programId}::${subjectCode.toUpperCase()}::${division.trim() || 'Div A'}`
}

export function getDivisionSubmissionRecord(
  programId: string,
  subjectCode: string,
  division: string,
): DivisionSubmissionRecord | null {
  const store = readSubmissionStore()
  return store[submissionKey(programId, subjectCode, division)] ?? null
}

export function recordDivisionSubmissionStatus(params: {
  programId: string
  subjectCode: string
  division: string
  status: 'draft' | 'submitted'
  updatedBy: string
  savedCount: number
}): DivisionSubmissionRecord {
  const store = readSubmissionStore()
  const key = submissionKey(params.programId, params.subjectCode, params.division)
  const record: DivisionSubmissionRecord = {
    key,
    programId: params.programId,
    subjectCode: params.subjectCode.toUpperCase(),
    division: params.division,
    status: params.status,
    updatedAt: new Date().toISOString(),
    updatedBy: params.updatedBy,
    savedCount: params.savedCount,
  }
  store[key] = record
  writeSubmissionStore(store)
  return record
}

let marksCache: { mtimeMs: number; data: Record<string, GradebookEntry> } | null = null

function readMarks(): Record<string, GradebookEntry> {
  ensureStorage()
  try {
    const filePath = getMarksFilePath()
    const stat = fs.statSync(filePath)
    if (marksCache && marksCache.mtimeMs === stat.mtimeMs) {
      return marksCache.data
    }
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Record<string, GradebookEntry>
    marksCache = { mtimeMs: stat.mtimeMs, data: parsed }
    return parsed
  } catch {
    return {}
  }
}

function writeMarks(data: Record<string, GradebookEntry>): void {
  ensureStorage()
  const filePath = getMarksFilePath()
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8')
  try {
    const stat = fs.statSync(filePath)
    marksCache = { mtimeMs: stat.mtimeMs, data }
  } catch {
    marksCache = null
  }
}

export function calculateGrade(marks: number): { grade: string; gradePoints: number } {
  if (marks >= 90) return { grade: 'O', gradePoints: 10 }
  if (marks >= 80) return { grade: 'A+', gradePoints: 9 }
  if (marks >= 70) return { grade: 'A', gradePoints: 8 }
  if (marks >= 60) return { grade: 'B+', gradePoints: 7 }
  if (marks >= 50) return { grade: 'B', gradePoints: 6 }
  if (marks >= 40) return { grade: 'C', gradePoints: 5 }
  return { grade: 'F', gradePoints: 0 }
}

/**
 * Key format: `${studentId}::${subjectCode}`
 */
function makeKey(studentId: string, subjectCode: string): string {
  return `${studentId}::${subjectCode.toUpperCase()}`
}

/**
 * Retrieve saved mark for a specific student and subject
 */
export function getStoredStudentSubjectMark(studentId: string, studentCode: string, subjectCode: string): GradebookEntry | null {
  const store = readMarks()
  const key1 = makeKey(studentId, subjectCode)
  if (store[key1]) return store[key1]
  if (studentCode) {
    const key2 = makeKey(studentCode, subjectCode)
    if (store[key2]) return store[key2]
  }
  return null
}

/**
 * Retrieve all saved marks for a student
 */
export function getAllStoredMarksForStudent(studentId: string, studentCode?: string): Record<string, GradebookEntry> {
  const store = readMarks()
  const result: Record<string, GradebookEntry> = {}
  for (const [, entry] of Object.entries(store)) {
    if (entry.studentId === studentId || (studentCode && entry.studentCode === studentCode)) {
      result[entry.subjectCode.toUpperCase()] = entry
    }
  }
  return result
}

/**
 * Build a one-pass index of all stored marks grouped by both student UUID and student code.
 * Used by University Rank List computation to avoid scanning the full store per student.
 */
export function getMarksIndexByStudent(): Map<string, Record<string, GradebookEntry>> {
  const store = readMarks()
  const index = new Map<string, Record<string, GradebookEntry>>()
  for (const [, entry] of Object.entries(store)) {
    const subKey = entry.subjectCode.toUpperCase()
    if (entry.studentId) {
      let bucket = index.get(entry.studentId)
      if (!bucket) {
        bucket = {}
        index.set(entry.studentId, bucket)
      }
      bucket[subKey] = entry
    }
    if (entry.studentCode) {
      let codeBucket = index.get(entry.studentCode)
      if (!codeBucket) {
        codeBucket = {}
        index.set(entry.studentCode, codeBucket)
      }
      codeBucket[subKey] = entry
    }
  }
  return index
}

export function splitTotalMarksIntoComponents(totalRaw: number): {
  internalMarks: number
  midSemMarks: number
  endSemMarks: number
} {
  const clamped = Math.min(100, Math.max(0, Math.round(totalRaw)))
  const internalMarks = Math.min(30, Math.round(clamped * 0.3))
  const midSemMarks = Math.min(20, Math.round(clamped * 0.2))
  const endSemMarks = Math.min(50, Math.max(0, clamped - internalMarks - midSemMarks))
  return { internalMarks, midSemMarks, endSemMarks }
}

function compileEntry(params: {
  studentId: string
  studentCode: string
  studentName: string
  email?: string
  attendance?: number
  subjectCode: string
  subjectName: string
  internalMarks: number
  midSemMarks: number
  endSemMarks: number
  graceMarksApplied?: number
  updatedBy: string
  now: string
}): GradebookEntry {
  const internal = Math.min(30, Math.max(0, Math.round(Number(params.internalMarks) || 0)))
  const midSem = Math.min(20, Math.max(0, Math.round(Number(params.midSemMarks) || 0)))
  const endSem = Math.min(50, Math.max(0, Math.round(Number(params.endSemMarks) || 0)))
  let rawTotal = internal + midSem + endSem

  let graceMarksApplied = params.graceMarksApplied || 0
  let status: GradeStatus = 'passed'

  if (rawTotal >= 35 && rawTotal < 40) {
    graceMarksApplied = 40 - rawTotal
    rawTotal = 40
    status = 'passed_with_grace'
  } else if (rawTotal < 40) {
    status = 'failed'
    graceMarksApplied = 0
  }

  const { grade, gradePoints } = calculateGrade(rawTotal)

  return {
    studentId: params.studentId,
    studentCode: params.studentCode,
    studentName: params.studentName,
    email: params.email,
    attendance: params.attendance,
    subjectCode: params.subjectCode.toUpperCase(),
    subjectName: params.subjectName,
    internalMarks: internal,
    midSemMarks: midSem,
    endSemMarks: endSem,
    totalMarks: rawTotal,
    grade,
    gradePoints,
    status,
    graceMarksApplied: graceMarksApplied > 0 ? graceMarksApplied : undefined,
    marksEntered: true,
    updatedAt: params.now,
    updatedBy: params.updatedBy,
  }
}

export interface ImportedMarkItem {
  studentId: string // DB uuid
  studentCode: string
  studentName: string
  email?: string
  attendance?: number
  subjectCode: string
  subjectName?: string
  internalMarks?: number
  midSemMarks?: number
  endSemMarks?: number
  totalMarks?: number
}

/**
 * Persist subject marks imported via Excel (either during Student Import or Gradebook Import).
 */
export function saveImportedMarksBatch(
  items: ImportedMarkItem[],
  updatedBy = 'Excel Import',
): number {
  if (items.length === 0) return 0
  const store = readMarks()
  const now = new Date().toISOString()
  let count = 0

  for (const item of items) {
    let internal = item.internalMarks
    let midSem = item.midSemMarks
    let endSem = item.endSemMarks

    if (internal === undefined && midSem === undefined && endSem === undefined) {
      if (item.totalMarks === undefined) continue
      const split = splitTotalMarksIntoComponents(item.totalMarks)
      internal = split.internalMarks
      midSem = split.midSemMarks
      endSem = split.endSemMarks
    }

    const entry = compileEntry({
      studentId: item.studentId,
      studentCode: item.studentCode,
      studentName: item.studentName,
      email: item.email,
      attendance: item.attendance,
      subjectCode: item.subjectCode,
      subjectName: item.subjectName || item.subjectCode.toUpperCase(),
      internalMarks: internal ?? 0,
      midSemMarks: midSem ?? 0,
      endSemMarks: endSem ?? 0,
      updatedBy,
      now,
    })

    store[makeKey(item.studentId, item.subjectCode)] = entry
    if (item.studentCode) {
      store[makeKey(item.studentCode, item.subjectCode)] = entry
    }
    count++
  }

  writeMarks(store)
  invalidateRankingsCache()
  return count
}

/**
 * Recomputes live GPA from stored gradebook marks for the given students and
 * synchronizes Student.gpa in PostgreSQL so Students Directory, Final Results,
 * and Rank List remain 100% consistent in real time.
 */
export async function syncStudentGpasFromGradebook(studentIds: string[]): Promise<void> {
  const uniqueIds = [...new Set(studentIds)].filter(Boolean)
  if (uniqueIds.length === 0) return

  const store = readMarks()
  const students = await prisma.student.findMany({
    where: { id: { in: uniqueIds } },
    include: {
      program: {
        include: {
          semesters: {
            include: { subjects: true },
          },
        },
      },
    },
  })

  for (const stu of students) {
    const creditByCode = new Map<string, number>()
    for (const sem of stu.program.semesters) {
      for (const sub of sem.subjects) {
        creditByCode.set(sub.code.toUpperCase(), sub.credits)
      }
    }

    const stuEntries = Object.values(store).filter(
      (e) =>
        (e.studentId === stu.id || e.studentCode === stu.studentId) &&
        e.marksEntered !== false &&
        e.status !== 'pending',
    )

    // Deduplicate by subjectCode
    const bySub = new Map<string, GradebookEntry>()
    for (const e of stuEntries) {
      bySub.set(e.subjectCode.toUpperCase(), e)
    }
    const evaluated = Array.from(bySub.values())
    if (evaluated.length === 0) continue

    const newSgpa = calculateSgpa(
      evaluated.map((e) => ({
        credits: creditByCode.get(e.subjectCode.toUpperCase()) ?? 4,
        gradePoints: e.gradePoints,
      })),
    )
    const totalObtained = evaluated.reduce((sum, e) => sum + e.totalMarks, 0)
    const pct = calculatePercentage(totalObtained, evaluated.length * 100)
    const newGpa = calculateCumulativeCgpa(newSgpa, pct)

    if (Math.abs(newGpa - stu.gpa) > 0.001) {
      await prisma.student.update({
        where: { id: stu.id },
        data: { gpa: newGpa },
      })
    }
  }

  invalidateRankingsCache()
}

/**
 * Get gradebook matrix for a department, program, semester, and subject.
 * Real-life mode: never fabricates fake marks from GPA when marks haven't been entered.
 */
export async function getGradebookMatrix(
  params: {
    departmentId?: string
    programId?: string
    semesterId?: string
    subjectCode?: string
    division?: string
  },
  user?: { id: string; role: Role; departmentId: string | null },
) {
  const isDeptScoped = user && (user.role === 'hod' || user.role === 'faculty') && user.departmentId

  // Security check: if HOD/Faculty manually requests a department or program outside their scope
  if (isDeptScoped && params.departmentId && params.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access denied: You can only view gradebook records within your assigned department.')
  }

  if (isDeptScoped && params.programId) {
    const requestedProgram = await prisma.program.findUnique({ where: { id: params.programId } })
    if (requestedProgram && requestedProgram.departmentId !== user.departmentId) {
      throw new ApiError(403, 'Access denied: You can only view gradebook records within your assigned department.')
    }
  }

  const effectiveDepartmentId = isDeptScoped ? user.departmentId! : params.departmentId

  const departments = await prisma.department.findMany({
    where: isDeptScoped ? { id: user.departmentId! } : undefined,
    orderBy: { name: 'asc' },
    select: { id: true, name: true, code: true },
  })

  // Query programs with semesters & subjects (scoped by department if provided/enforced)
  const programs = await prisma.program.findMany({
    where: effectiveDepartmentId ? { departmentId: effectiveDepartmentId } : undefined,
    include: {
      department: true,
      semesters: {
        include: {
          subjects: {
            orderBy: { code: 'asc' },
          },
        },
        orderBy: [{ year: 'asc' }, { name: 'asc' }],
      },
    },
    orderBy: { name: 'asc' },
  })

  const selectedProgram = params.programId
    ? programs.find((p) => p.id === params.programId) || programs[0]
    : programs.find((p) => p.semesters.some((s) => s.subjects.length > 0)) || programs[0]

  if (!selectedProgram) {
    return {
      departments,
      selectedDepartment: effectiveDepartmentId
        ? departments.find((d) => d.id === effectiveDepartmentId) || null
        : null,
      programs: [],
      semesters: [],
      subjects: [],
      selectedProgram: null,
      selectedSemester: null,
      selectedSubject: null,
      divisions: ['Div A'],
      selectedDivision: 'all',
      assignedFaculty: null,
      selectedRegulation: null,
      submissionStatus: 'pending' as DivisionSubmissionStatus,
      subjectSummary: {
        appearedCount: 0,
        internalAvg: 0,
        midSemAvg: 0,
        endSemAvg: 0,
        totalAvg: 0,
        highest: 0,
        lowest: 0,
        passRate: 0,
        failedCount: 0,
      },
      students: [],
    }
  }

  const activeSemesters = selectedProgram.semesters
  const selectedSemester = params.semesterId
    ? activeSemesters.find((s) => s.id === params.semesterId) || activeSemesters[0] || null
    : activeSemesters[0] || null

  const subjects = selectedSemester ? selectedSemester.subjects : []
  const selectedSubject = params.subjectCode
    ? subjects.find((s) => s.code.toUpperCase() === params.subjectCode?.toUpperCase()) || subjects[0] || null
    : subjects[0] || null

  // Query enrolled students for this program & semester year (fallback to all students in program if year differs)
  let allCohortStudents = selectedSemester
    ? await prisma.student.findMany({
        where: {
          programId: selectedProgram.id,
          year: selectedSemester.year,
        },
        orderBy: { studentId: 'asc' },
      })
    : []

  if (allCohortStudents.length === 0) {
    allCohortStudents = await prisma.student.findMany({
      where: { programId: selectedProgram.id },
      orderBy: { studentId: 'asc' },
    })
  }

  const divisionSet = new Set<string>(['Div A'])
  for (const s of allCohortStudents) {
    if (s.division) divisionSet.add(s.division)
  }
  const divisions = Array.from(divisionSet).sort()
  const selectedDivision = params.division && params.division !== 'all' ? params.division : 'all'

  const students =
    selectedDivision === 'all'
      ? allCohortStudents
      : allCohortStudents.filter((s) => (s.division || 'Div A') === selectedDivision)

  const targetAllocDivision = selectedDivision === 'all' ? divisions[0] || 'Div A' : selectedDivision
  let assignedFaculty: { id: string; name: string; email: string } | null = null
  if (selectedSubject) {
    const alloc = await prisma.facultyAllocation.findUnique({
      where: { subjectId_division: { subjectId: selectedSubject.id, division: targetAllocDivision } },
      include: { faculty: { select: { id: true, name: true, email: true } } },
    })
    if (alloc) {
      assignedFaculty = alloc.faculty
    } else {
      // Fallback to department faculty if not explicitly allocated yet
      const fallbackFaculty = await prisma.user.findFirst({
        where: { departmentId: selectedProgram.departmentId, role: 'faculty', isActive: true },
        select: { id: true, name: true, email: true },
        orderBy: { name: 'asc' },
      })
      assignedFaculty = fallbackFaculty
    }
  }

  const storedMarks = readMarks()

  // Build matrix rows — real saved marks only, or blank pending entry (never fabricated!)
  const matrixRows = students.map((stu) => {
    const subCode = selectedSubject?.code.toUpperCase() || ''
    const key = subCode ? makeKey(stu.id, subCode) : ''
    const keyByCode = subCode ? makeKey(stu.studentId, subCode) : ''
    const saved = subCode ? storedMarks[key] || storedMarks[keyByCode] : undefined
    const attendance = stu.attendance != null ? Math.round(stu.attendance) : 85
    const division = stu.division || 'Div A'

    if (saved) {
      return {
        ...saved,
        studentId: stu.id,
        studentCode: stu.studentId,
        studentName: stu.name,
        email: stu.email,
        division,
        attendance,
        marksEntered: true,
        isCustomSaved: true,
      }
    }

    return {
      studentId: stu.id,
      studentCode: stu.studentId,
      studentName: stu.name,
      email: stu.email,
      division,
      attendance,
      subjectCode: subCode || '—',
      subjectName: selectedSubject?.name || 'No subject configured',
      internalMarks: 0,
      midSemMarks: 0,
      endSemMarks: 0,
      totalMarks: 0,
      grade: '—',
      gradePoints: 0,
      status: 'pending' as GradeStatus,
      marksEntered: false,
      updatedAt: stu.updatedAt.toISOString(),
      updatedBy: 'Not Entered',
      isCustomSaved: false,
    }
  })

  const enteredRows = matrixRows.filter((r) => r.marksEntered)
  const appearedCount = enteredRows.length
  const subjectSummary =
    appearedCount > 0
      ? {
          appearedCount,
          internalAvg: Math.round((enteredRows.reduce((s, r) => s + r.internalMarks, 0) / appearedCount) * 10) / 10,
          midSemAvg: Math.round((enteredRows.reduce((s, r) => s + r.midSemMarks, 0) / appearedCount) * 10) / 10,
          endSemAvg: Math.round((enteredRows.reduce((s, r) => s + r.endSemMarks, 0) / appearedCount) * 10) / 10,
          totalAvg: Math.round((enteredRows.reduce((s, r) => s + r.totalMarks, 0) / appearedCount) * 10) / 10,
          highest: Math.max(...enteredRows.map((r) => r.totalMarks)),
          lowest: Math.min(...enteredRows.map((r) => r.totalMarks)),
          passRate: Math.round((enteredRows.filter((r) => r.status !== 'failed').length / appearedCount) * 1000) / 10,
          failedCount: enteredRows.filter((r) => r.status === 'failed').length,
        }
      : {
          appearedCount: 0,
          internalAvg: 0,
          midSemAvg: 0,
          endSemAvg: 0,
          totalAvg: 0,
          highest: 0,
          lowest: 0,
          passRate: 0,
          failedCount: 0,
        }

  const subRec = selectedSubject
    ? getDivisionSubmissionRecord(selectedProgram.id, selectedSubject.code, targetAllocDivision)
    : null
  const submissionStatus: DivisionSubmissionStatus = subRec
    ? subRec.status
    : appearedCount > 0
      ? 'draft'
      : 'pending'

  const activeReg = await prisma.regulation.findFirst({
    where: { programId: selectedProgram.id, status: 'published' },
    select: { id: true, code: true, name: true },
    orderBy: { effectiveDate: 'desc' },
  })
  const selectedRegulation = activeReg ?? {
    id: '',
    code: `REG-${selectedProgram.department.code}-2024`,
    name: `${selectedProgram.name} Academic Regulations`,
  }

  return {
    departments,
    selectedDepartment: {
      id: selectedProgram.department.id,
      name: selectedProgram.department.name,
      code: selectedProgram.department.code,
    },
    programs: programs.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      departmentId: p.departmentId,
      department: p.department.name,
    })),
    semesters: activeSemesters.map((s) => ({ id: s.id, name: s.name, year: s.year })),
    subjects: subjects.map((s) => ({ id: s.id, code: s.code, name: s.name, credits: s.credits })),
    divisions,
    selectedDivision,
    assignedFaculty,
    selectedRegulation,
    submissionStatus,
    subjectSummary,
    selectedProgram: {
      id: selectedProgram.id,
      name: selectedProgram.name,
      code: selectedProgram.code,
      departmentId: selectedProgram.departmentId,
      departmentName: selectedProgram.department.name,
    },
    selectedSemester: selectedSemester
      ? { id: selectedSemester.id, name: selectedSemester.name, year: selectedSemester.year }
      : null,
    selectedSubject: selectedSubject
      ? { id: selectedSubject.id, code: selectedSubject.code, name: selectedSubject.name, credits: selectedSubject.credits }
      : null,
    students: matrixRows,
  }
}

/**
 * Save multiple student marks for a subject
 */
export async function saveGradebookEntries(
  input: SaveGradebookInput,
  user: { id: string; name?: string; role: Role; departmentId?: string | null },
) {
  if (user.role === 'student') {
    throw new ApiError(403, 'Students are not authorized to edit gradebook marks.')
  }

  const { subjectCode, subjectName = '', entries } = input
  if (!subjectCode) {
    throw new ApiError(400, 'Subject code is required.')
  }

  const store = readMarks()
  const updatedEntries: GradebookEntry[] = []

  const studentIds = entries.map((e) => e.studentId)
  const students = await prisma.student.findMany({
    where: { id: { in: studentIds } },
    include: { program: true },
  })

  if ((user.role === 'hod' || user.role === 'faculty') && user.departmentId) {
    const invalid = students.find((s) => s.program.departmentId !== user.departmentId)
    if (invalid) {
      throw new ApiError(403, `Access denied: Student "${invalid.name}" (${invalid.studentId}) belongs to another department.`)
    }
  }

  const studentMap = new Map(students.map((s) => [s.id, s]))
  const updaterName = user.name || `${user.role.toUpperCase()} (${user.id.slice(0, 6)})`
  const now = new Date().toISOString()

  for (const item of entries) {
    // Skip untouched pending rows so ungraded students stay marked as pending
    if (item.marksEntered === false) continue

    const stu = studentMap.get(item.studentId)
    const stuCode = stu ? stu.studentId : item.studentId
    const stuName = stu ? stu.name : 'Student'

    const entry = compileEntry({
      studentId: item.studentId,
      studentCode: stuCode,
      studentName: stuName,
      email: stu?.email,
      attendance: stu?.attendance != null ? Math.round(stu.attendance) : undefined,
      subjectCode,
      subjectName,
      internalMarks: item.internalMarks,
      midSemMarks: item.midSemMarks,
      endSemMarks: item.endSemMarks,
      graceMarksApplied: item.graceMarksApplied,
      updatedBy: updaterName,
      now,
    })

    store[makeKey(item.studentId, subjectCode)] = entry
    if (stuCode) {
      store[makeKey(stuCode, subjectCode)] = entry
    }

    updatedEntries.push(entry)
  }

  writeMarks(store)
  await syncStudentGpasFromGradebook(updatedEntries.map((e) => e.studentId))

  const affectedProgramIds = [...new Set(students.map((s) => s.programId).filter(Boolean))]
  const targetProgramId = input.programId || affectedProgramIds[0]
  if (targetProgramId && updatedEntries.length > 0) {
    const affectedDivisions = new Set<string>(
      input.division && input.division !== 'all'
        ? [input.division]
        : students.map((s) => s.division || 'Div A'),
    )
    for (const div of affectedDivisions) {
      recordDivisionSubmissionStatus({
        programId: targetProgramId,
        subjectCode,
        division: div,
        status: input.submitForModeration ? 'submitted' : 'draft',
        updatedBy: updaterName,
        savedCount: updatedEntries.length,
      })
    }
  }

  return {
    success: true,
    savedCount: updatedEntries.length,
    subjectCode: subjectCode.toUpperCase(),
    updatedAt: now,
    entries: updatedEntries,
  }
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
}

/**
 * Generates an Excel marks-entry sheet pre-populated with the enrolled students
 * for the selected Department, Program, Semester, and Subject.
 */
export async function buildGradebookExcelTemplate(
  params: {
    departmentId?: string
    programId?: string
    semesterId?: string
    subjectCode?: string
    division?: string
  },
  user: { id: string; role: Role; departmentId: string | null },
): Promise<{ buffer: Buffer; filename: string }> {
  const matrix = await getGradebookMatrix(params, user)
  if (!matrix.selectedProgram || !matrix.selectedSubject) {
    throw new ApiError(400, 'Select a valid program and subject with configured curriculum before downloading a marks sheet.')
  }

  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'LJ University — Result Engine'
  workbook.created = new Date()

  const sheet = workbook.addWorksheet('Marks Entry', {
    views: [{ state: 'frozen', ySplit: 4 }],
  })

  sheet.columns = [
    { key: 'studentCode', width: 20 },
    { key: 'studentName', width: 28 },
    { key: 'email', width: 32 },
    { key: 'attendance', width: 14 },
    { key: 'internal', width: 15 },
    { key: 'midSem', width: 15 },
    { key: 'endSem', width: 15 },
    { key: 'total', width: 14 },
    { key: 'grade', width: 12 },
    { key: 'status', width: 18 },
  ]

  sheet.mergeCells('A1:J1')
  const titleCell = sheet.getCell('A1')
  titleCell.value = 'LJ UNIVERSITY — FACULTY GRADEBOOK MARKS ENTRY SHEET'
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(1).height = 28

  sheet.mergeCells('A2:J2')
  const metaCell = sheet.getCell('A2')
  metaCell.value = `Department: ${matrix.selectedProgram.departmentName}  |  Program: ${matrix.selectedProgram.name} (${matrix.selectedProgram.code})  |  ${matrix.selectedSemester?.name ?? 'Semester'}  |  Subject: ${matrix.selectedSubject.code} - ${matrix.selectedSubject.name}`
  metaCell.font = { bold: true, size: 10, color: { argb: 'FF312E81' } }
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } }
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(2).height = 22

  sheet.mergeCells('A3:J3')
  const guideCell = sheet.getCell('A3')
  guideCell.value = 'Fill Internal (0–30), Mid-Sem (0–20), and End-Sem (0–50) columns. Total, Grade, and Status auto-calculate. Re-upload this file via "Import Marks (.xlsx)".'
  guideCell.font = { italic: true, size: 9, color: { argb: 'FF475569' } }
  guideCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
  guideCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(3).height = 20

  const headerRow = sheet.getRow(4)
  headerRow.values = [
    'Student ID *',
    'Student Name',
    'Email',
    'Attendance %',
    'Internal (/30)',
    'Mid-Sem (/20)',
    'End-Sem (/50)',
    'Total (/100)',
    'Grade',
    'Result Status',
  ]
  headerRow.height = 26
  headerRow.eachCell((cell, colNumber) => {
    const isInput = colNumber >= 5 && colNumber <= 7
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isInput ? 'FF065F46' : 'FF1E293B' },
    }
    cell.alignment = { vertical: 'middle', horizontal: colNumber >= 4 ? 'center' : 'left' }
    cell.border = THIN_BORDER
  })

  matrix.students.forEach((stu, idx) => {
    const rIdx = 5 + idx
    const row = sheet.getRow(rIdx)
    row.getCell(1).value = stu.studentCode
    row.getCell(2).value = stu.studentName
    row.getCell(3).value = stu.email
    row.getCell(4).value = stu.attendance ?? 85
    if (stu.marksEntered) {
      row.getCell(5).value = stu.internalMarks
      row.getCell(6).value = stu.midSemMarks
      row.getCell(7).value = stu.endSemMarks
    }
    row.getCell(8).value = {
      formula: `IF(AND(E${rIdx}="",F${rIdx}="",G${rIdx}=""),"",SUM(E${rIdx}:G${rIdx}))`,
      ...(stu.marksEntered ? { result: stu.totalMarks } : {}),
    }
    row.getCell(9).value = {
      formula: `IF(H${rIdx}="","—",IF(H${rIdx}>=90,"O",IF(H${rIdx}>=80,"A+",IF(H${rIdx}>=70,"A",IF(H${rIdx}>=60,"B+",IF(H${rIdx}>=50,"B",IF(H${rIdx}>=40,"C","F")))))))`,
      ...(stu.marksEntered ? { result: stu.grade } : {}),
    }
    row.getCell(10).value = {
      formula: `IF(H${rIdx}="","PENDING",IF(H${rIdx}>=40,"PASS",IF(H${rIdx}>=35,"GRACE ELIGIBLE","FAIL")))`,
      ...(stu.marksEntered ? { result: stu.status.toUpperCase() } : {}),
    }

    row.getCell(5).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 30] }
    row.getCell(6).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 20] }
    row.getCell(7).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 50] }

    row.eachCell({ includeEmpty: true }, (cell, c) => {
      cell.border = THIN_BORDER
      cell.font = { size: 10, color: { argb: 'FF0F172A' } }
      if (c >= 4) cell.alignment = { vertical: 'middle', horizontal: 'center' }
      if (c >= 5 && c <= 7) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } }
      }
    })
  })

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  const safeCode = matrix.selectedSubject.code.replace(/[^A-Za-z0-9_-]/g, '')
  const safeProg = matrix.selectedProgram.code.replace(/[^A-Za-z0-9_-]/g, '')
  return {
    buffer,
    filename: `marks-sheet-${safeProg}-${safeCode}.xlsx`,
  }
}

function cellTextValue(cell: ExcelJS.Cell): string {
  const val = cell.value
  if (val === null || val === undefined) return ''
  if (typeof val === 'object' && 'result' in val) {
    const r = (val as ExcelJS.CellFormulaValue).result
    return r === null || r === undefined ? '' : String(r).trim()
  }
  return cell.text?.trim() ?? String(val).trim()
}

export async function importGradebookExcel(
  buffer: Buffer,
  filename: string,
  params: { programId: string; semesterId?: string; subjectCode: string; subjectName?: string },
  user: { id: string; name?: string; role: Role; departmentId?: string | null },
) {
  if (user.role === 'student') {
    throw new ApiError(403, 'Students are not authorized to import gradebook marks.')
  }
  if (!params.programId || !params.subjectCode) {
    throw new ApiError(400, 'Program and Subject Code are required to import marks.')
  }

  const program = await prisma.program.findUnique({ where: { id: params.programId } })
  if (!program) throw new ApiError(404, 'Program not found.')
  if ((user.role === 'hod' || user.role === 'faculty') && user.departmentId && program.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access denied: You can only import marks for your assigned department.')
  }

  const workbook = new ExcelJS.Workbook()
  if (filename.toLowerCase().endsWith('.csv')) {
    const stream = new Readable({
      read() {
        this.push(buffer)
        this.push(null)
      },
    })
    await workbook.csv.read(stream)
  } else {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
  }

  const sheet = workbook.worksheets[0]
  if (!sheet) throw new ApiError(400, 'Spreadsheet contains no worksheets.')

  const aliasMap: Record<string, string> = {
    studentid: 'studentCode',
    rollno: 'studentCode',
    rollnumber: 'studentCode',
    email: 'email',
    internal: 'internal',
    internal30: 'internal',
    internalmarks: 'internal',
    midsem: 'midSem',
    midsem20: 'midSem',
    midsemmarks: 'midSem',
    endsem: 'endSem',
    endsem50: 'endSem',
    endsemmarks: 'endSem',
    total: 'total',
    total100: 'total',
    totalmarks: 'total',
    marks: 'total',
  }

  let headerRowIdx = 1
  for (let r = 1; r <= Math.min(10, sheet.rowCount || 10); r++) {
    const row = sheet.getRow(r)
    let hasStudentCol = false
    let hasMarksCol = false
    row.eachCell((cell) => {
      const norm = cellTextValue(cell).toLowerCase().replace(/[^a-z0-9]/g, '')
      if (aliasMap[norm] === 'studentCode' || aliasMap[norm] === 'email') hasStudentCol = true
      if (['internal', 'midSem', 'endSem', 'total'].includes(aliasMap[norm])) hasMarksCol = true
    })
    if (hasStudentCol && hasMarksCol) {
      headerRowIdx = r
      break
    }
  }

  const cols: (string | undefined)[] = []
  sheet.getRow(headerRowIdx).eachCell({ includeEmpty: true }, (cell, colNum) => {
    const norm = cellTextValue(cell).toLowerCase().replace(/[^a-z0-9]/g, '')
    cols[colNum] = aliasMap[norm]
  })

  const studentsInProgram = await prisma.student.findMany({
    where: { programId: params.programId },
  })
  const byCode = new Map(studentsInProgram.map((s) => [s.studentId.toUpperCase(), s]))
  const byEmail = new Map(studentsInProgram.map((s) => [s.email.toLowerCase(), s]))

  const toSave: ImportedMarkItem[] = []
  const errors: { row: number; reason: string }[] = []

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowIdx) return
    const raw: Record<string, string> = {}
    row.eachCell({ includeEmpty: true }, (cell, colNum) => {
      const k = cols[colNum]
      if (!k) return
      const txt = cellTextValue(cell)
      if (txt) raw[k] = txt
    })

    if (!raw.studentCode && !raw.email) return
    const stu =
      (raw.studentCode ? byCode.get(raw.studentCode.trim().toUpperCase()) : undefined) ??
      (raw.email ? byEmail.get(raw.email.trim().toLowerCase()) : undefined)

    if (!stu) {
      errors.push({ row: rowNumber, reason: `Student "${raw.studentCode || raw.email}" not found in ${program.code}.` })
      return
    }

    const numOrUndef = (v?: string) => {
      if (v === undefined || v === '') return undefined
      const n = Number(v)
      return Number.isNaN(n) || !Number.isFinite(n) ? undefined : n
    }

    const internal = numOrUndef(raw.internal)
    const midSem = numOrUndef(raw.midSem)
    const endSem = numOrUndef(raw.endSem)
    const total = numOrUndef(raw.total)

    if (internal === undefined && midSem === undefined && endSem === undefined && total === undefined) {
      return // blank marks row — skip quietly
    }

    toSave.push({
      studentId: stu.id,
      studentCode: stu.studentId,
      studentName: stu.name,
      email: stu.email,
      attendance: stu.attendance != null ? Math.round(stu.attendance) : undefined,
      subjectCode: params.subjectCode.toUpperCase(),
      subjectName: params.subjectName || params.subjectCode.toUpperCase(),
      internalMarks: internal,
      midSemMarks: midSem,
      endSemMarks: endSem,
      totalMarks: total,
    })
  })

  const updaterName = user.name || `${user.role.toUpperCase()} (Excel Import)`
  const savedCount = saveImportedMarksBatch(toSave, updaterName)
  if (savedCount > 0) {
    await syncStudentGpasFromGradebook(toSave.map((item) => item.studentId))
  }

  return {
    savedCount,
    skippedCount: errors.length,
    errors,
    subjectCode: params.subjectCode.toUpperCase(),
  }
}
