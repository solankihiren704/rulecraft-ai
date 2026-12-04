import PDFDocument from 'pdfkit'
import { prisma } from '@/config/prisma'
import { ApiError } from '@/middleware/errorHandler'
import {
  getDivisionSubmissionRecord,
  getMarksIndexByStudent,
  type DivisionSubmissionStatus,
  type GradebookEntry,
} from '@/modules/results/gradebook.store'
import { ensureDefaultFacultyAllocations } from '@/modules/allocations/allocations.service'
import type { Role } from '@/types'

interface CurrentUser {
  id: string
  role: Role
  departmentId: string | null
}

export interface SubjectAnalyticsRow {
  subjectId: string
  subjectCode: string
  subjectName: string
  credits: number
  departmentId: string
  departmentCode: string
  departmentName: string
  programId: string
  programCode: string
  programName: string
  semesterId: string
  semesterName: string
  semesterYear: number
  totalEnrolled: number
  appearedCount: number
  internalAvg: number // /30
  midSemAvg: number // /20
  endSemAvg: number // /50
  externalAvg: number // /70 (mid + end)
  averageTotal: number // /100
  highestTotal: number
  lowestTotal: number
  passedCount: number
  graceCount: number
  failedCount: number
  passPercentage: number
  isBottleneck: boolean
}

export interface FacultyCourseOutcome {
  allocationId: string
  facultyId: string
  facultyName: string
  facultyEmail: string
  departmentId: string
  departmentCode: string
  departmentName: string
  programId: string
  programCode: string
  programName: string
  subjectId: string
  subjectCode: string
  subjectName: string
  credits: number
  semesterName: string
  semesterYear: number
  division: string
  assignedStudents: number
  evaluatedCount: number
  classAverageScore: number
  averageSgpa: number
  passRatePercentage: number
  gradeDistribution: Record<'O' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F', number>
  topGradesCount: number // O + A+ + A
  failCount: number // F
  submissionStatus: DivisionSubmissionStatus
  submittedAt: string | null
}

export interface FacultySummaryCard {
  facultyId: string
  facultyName: string
  facultyEmail: string
  departmentName: string
  coursesCount: number
  divisions: string[]
  evaluatedStudents: number
  averageScore: number
  averageSgpa: number
  passRatePercentage: number
  submittedCount: number
  draftCount: number
  pendingCount: number
}

function round1(val: number): number {
  return Math.round(val * 10) / 10
}

function round2(val: number): number {
  return Math.round(val * 100) / 100
}

export async function getSubjectAnalytics(
  filters: {
    departmentId?: string
    programId?: string
    semesterId?: string
    semesterName?: string
    division?: string
  },
  user: CurrentUser,
) {
  const isHodScoped = user.role === 'hod' && user.departmentId
  if (isHodScoped && filters.departmentId && filters.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access denied: You can only view analytics within your assigned department.')
  }
  const effectiveDeptId = isHodScoped ? user.departmentId! : filters.departmentId

  const [departments, programs, subjects, students] = await Promise.all([
    prisma.department.findMany({
      where: isHodScoped ? { id: user.departmentId! } : undefined,
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true },
    }),
    prisma.program.findMany({
      where: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
      include: { semesters: { orderBy: [{ year: 'asc' }, { name: 'asc' }] } },
      orderBy: { name: 'asc' },
    }),
    prisma.subject.findMany({
      where: {
        semesterId: filters.semesterId || undefined,
        semester: {
          name: filters.semesterName || undefined,
          programId: filters.programId || undefined,
          program: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
        },
      },
      include: {
        semester: {
          include: {
            program: { include: { department: true } },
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
      select: { id: true, studentId: true, programId: true, year: true, division: true, status: true },
    }),
  ])

  const marksIndex = getMarksIndexByStudent()

  const studentsByProg = new Map<string, typeof students>()
  const divisionSet = new Set<string>(['Div A'])
  for (const s of students) {
    divisionSet.add(s.division || 'Div A')
    const list = studentsByProg.get(s.programId) ?? []
    list.push(s)
    studentsByProg.set(s.programId, list)
  }

  const rows: SubjectAnalyticsRow[] = []

  for (const sub of subjects) {
    const prog = sub.semester.program
    const allProgStudents = studentsByProg.get(prog.id) ?? []
    const yearStudents = allProgStudents.filter((s) => s.year === sub.semester.year)
    const baseCohort = yearStudents.length > 0 ? yearStudents : allProgStudents
    const cohort =
      filters.division && filters.division !== 'all'
        ? baseCohort.filter((s) => (s.division || 'Div A') === filters.division)
        : baseCohort

    const subCode = sub.code.toUpperCase()
    const entries: GradebookEntry[] = []

    for (const s of cohort) {
      const m = marksIndex.get(s.id) ?? marksIndex.get(s.studentId)
      const entry = m?.[subCode]
      if (entry && entry.marksEntered !== false && entry.status !== 'pending') {
        entries.push(entry)
      }
    }

    const appearedCount = entries.length
    const internalAvg = appearedCount > 0 ? round1(entries.reduce((a, e) => a + e.internalMarks, 0) / appearedCount) : 0
    const midSemAvg = appearedCount > 0 ? round1(entries.reduce((a, e) => a + e.midSemMarks, 0) / appearedCount) : 0
    const endSemAvg = appearedCount > 0 ? round1(entries.reduce((a, e) => a + e.endSemMarks, 0) / appearedCount) : 0
    const externalAvg = round1(midSemAvg + endSemAvg)
    const averageTotal = appearedCount > 0 ? round1(entries.reduce((a, e) => a + e.totalMarks, 0) / appearedCount) : 0
    const highestTotal = appearedCount > 0 ? Math.max(...entries.map((e) => e.totalMarks)) : 0
    const lowestTotal = appearedCount > 0 ? Math.min(...entries.map((e) => e.totalMarks)) : 0
    const passedCount = entries.filter((e) => e.status === 'passed').length
    const graceCount = entries.filter((e) => e.status === 'passed_with_grace').length
    const failedCount = entries.filter((e) => e.status === 'failed').length
    const passPercentage = appearedCount > 0 ? round1(((passedCount + graceCount) / appearedCount) * 100) : 0
    const isBottleneck = appearedCount > 0 && (passPercentage < 80 || failedCount >= 2)

    rows.push({
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      credits: sub.credits,
      departmentId: prog.department.id,
      departmentCode: prog.department.code,
      departmentName: prog.department.name,
      programId: prog.id,
      programCode: prog.code,
      programName: prog.name,
      semesterId: sub.semester.id,
      semesterName: sub.semester.name,
      semesterYear: sub.semester.year,
      totalEnrolled: cohort.length,
      appearedCount,
      internalAvg,
      midSemAvg,
      endSemAvg,
      externalAvg,
      averageTotal,
      highestTotal,
      lowestTotal,
      passedCount,
      graceCount,
      failedCount,
      passPercentage,
      isBottleneck,
    })
  }

  const evaluatedSubjects = rows.filter((r) => r.appearedCount > 0)
  const overallAvg =
    evaluatedSubjects.length > 0
      ? round1(evaluatedSubjects.reduce((s, r) => s + r.averageTotal, 0) / evaluatedSubjects.length)
      : 0
  const overallPassRate =
    evaluatedSubjects.length > 0
      ? round1(evaluatedSubjects.reduce((s, r) => s + r.passPercentage, 0) / evaluatedSubjects.length)
      : 0

  // Cohort Clear Pass Rate (exact match to University Ranks: active students with 0 backlogs / filtered students)
  const matchingStudents =
    filters.division && filters.division !== 'all'
      ? students.filter((s) => (s.division || 'Div A') === filters.division)
      : students
  const studentClearPassCount = matchingStudents.filter((s) => {
    if (s.status !== 'active') return false
    const stuMarks = marksIndex.get(s.id) ?? marksIndex.get(s.studentId) ?? {}
    return !Object.values(stuMarks).some((e) => e.marksEntered !== false && e.status === 'failed')
  }).length
  const cohortClearPassRate =
    matchingStudents.length > 0 ? round1((studentClearPassCount / matchingStudents.length) * 100) : 0

  const bottleneckCount = rows.filter((r) => r.isBottleneck).length
  const semesterNames = [...new Set(programs.flatMap((p) => p.semesters.map((s) => s.name)))].sort()

  return {
    summary: {
      totalSubjects: rows.length,
      evaluatedSubjects: evaluatedSubjects.length,
      overallAvg,
      overallPassRate,
      cohortClearPassRate,
      bottleneckCount,
    },
    subjects: rows,
    departments,
    programs: programs.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      departmentId: p.departmentId,
      semesters: p.semesters.map((s) => ({ id: s.id, name: s.name, year: s.year })),
    })),
    semesterNames,
    divisions: Array.from(divisionSet).sort(),
  }
}

export async function getFacultyPerformance(
  filters: {
    departmentId?: string
    semesterName?: string
    division?: string
  },
  user: CurrentUser,
) {
  await ensureDefaultFacultyAllocations()

  const isHodScoped = user.role === 'hod' && user.departmentId
  if (isHodScoped && filters.departmentId && filters.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access denied: You can only view faculty performance within your assigned department.')
  }
  const effectiveDeptId = isHodScoped ? user.departmentId! : filters.departmentId

  const [departments, allocations, students, semesters] = await Promise.all([
    prisma.department.findMany({
      where: isHodScoped ? { id: user.departmentId! } : undefined,
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true },
    }),
    prisma.facultyAllocation.findMany({
      where: {
        division: filters.division && filters.division !== 'all' ? filters.division : undefined,
        subject: {
          semester: {
            name: filters.semesterName || undefined,
            program: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
          },
        },
      },
      include: {
        faculty: { select: { id: true, name: true, email: true } },
        subject: {
          include: {
            semester: {
              include: {
                program: { include: { department: true } },
              },
            },
          },
        },
      },
      orderBy: [
        { faculty: { name: 'asc' } },
        { subject: { code: 'asc' } },
        { division: 'asc' },
      ],
    }),
    prisma.student.findMany({
      where: {
        program: effectiveDeptId ? { departmentId: effectiveDeptId } : undefined,
      },
      select: { id: true, studentId: true, programId: true, year: true, division: true },
    }),
    prisma.semester.findMany({
      where: effectiveDeptId ? { program: { departmentId: effectiveDeptId } } : undefined,
      select: { name: true },
      distinct: ['name'],
      orderBy: { name: 'asc' },
    }),
  ])

  const marksIndex = getMarksIndexByStudent()
  const studentsByProg = new Map<string, typeof students>()
  const divisionSet = new Set<string>(['Div A'])
  for (const s of students) {
    divisionSet.add(s.division || 'Div A')
    const list = studentsByProg.get(s.programId) ?? []
    list.push(s)
    studentsByProg.set(s.programId, list)
  }

  const outcomes: FacultyCourseOutcome[] = []
  const summaryMap = new Map<string, {
    facultyId: string
    facultyName: string
    facultyEmail: string
    departmentName: string
    coursesCount: number
    divisions: Set<string>
    evaluatedStudents: number
    scoreSum: number
    sgpaSum: number
    passedSum: number
    submittedCount: number
    draftCount: number
    pendingCount: number
  }>()

  for (const alloc of allocations) {
    const sub = alloc.subject
    const prog = sub.semester.program
    const dept = prog.department
    const div = alloc.division || 'Div A'

    const progStudents = studentsByProg.get(prog.id) ?? []
    const yearStudents = progStudents.filter((s) => s.year === sub.semester.year)
    const baseCohort = yearStudents.length > 0 ? yearStudents : progStudents
    const divStudents = baseCohort.filter((s) => (s.division || 'Div A') === div)

    const subCode = sub.code.toUpperCase()
    const entries: GradebookEntry[] = []
    for (const s of divStudents) {
      const m = marksIndex.get(s.id) ?? marksIndex.get(s.studentId)
      const entry = m?.[subCode]
      if (entry && entry.marksEntered !== false && entry.status !== 'pending') {
        entries.push(entry)
      }
    }

    const gradeDistribution: Record<'O' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F', number> = {
      O: 0,
      'A+': 0,
      A: 0,
      'B+': 0,
      B: 0,
      C: 0,
      F: 0,
    }
    let totalScoreSum = 0
    let totalGpSum = 0
    let passedOrGrace = 0

    for (const e of entries) {
      totalScoreSum += e.totalMarks
      totalGpSum += e.gradePoints
      if (e.status !== 'failed') passedOrGrace++
      if (e.grade in gradeDistribution) {
        gradeDistribution[e.grade as keyof typeof gradeDistribution]++
      }
    }

    const evaluatedCount = entries.length
    const classAverageScore = evaluatedCount > 0 ? round1(totalScoreSum / evaluatedCount) : 0
    const averageSgpa = evaluatedCount > 0 ? round2(totalGpSum / evaluatedCount) : 0
    const passRatePercentage = evaluatedCount > 0 ? round1((passedOrGrace / evaluatedCount) * 100) : 0
    const topGradesCount = gradeDistribution.O + gradeDistribution['A+'] + gradeDistribution.A
    const failCount = gradeDistribution.F

    const subRec = getDivisionSubmissionRecord(prog.id, sub.code, div)
    const submissionStatus: DivisionSubmissionStatus = subRec
      ? subRec.status
      : evaluatedCount > 0
        ? 'draft'
        : 'pending'

    outcomes.push({
      allocationId: alloc.id,
      facultyId: alloc.faculty.id,
      facultyName: alloc.faculty.name,
      facultyEmail: alloc.faculty.email,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      programId: prog.id,
      programCode: prog.code,
      programName: prog.name,
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      credits: sub.credits,
      semesterName: sub.semester.name,
      semesterYear: sub.semester.year,
      division: div,
      assignedStudents: divStudents.length,
      evaluatedCount,
      classAverageScore,
      averageSgpa,
      passRatePercentage,
      gradeDistribution,
      topGradesCount,
      failCount,
      submissionStatus,
      submittedAt: subRec?.updatedAt ?? null,
    })

    let card = summaryMap.get(alloc.faculty.id)
    if (!card) {
      card = {
        facultyId: alloc.faculty.id,
        facultyName: alloc.faculty.name,
        facultyEmail: alloc.faculty.email,
        departmentName: dept.name,
        coursesCount: 0,
        divisions: new Set<string>(),
        evaluatedStudents: 0,
        scoreSum: 0,
        sgpaSum: 0,
        passedSum: 0,
        submittedCount: 0,
        draftCount: 0,
        pendingCount: 0,
      }
      summaryMap.set(alloc.faculty.id, card)
    }
    card.coursesCount++
    card.divisions.add(div)
    card.evaluatedStudents += evaluatedCount
    card.scoreSum += totalScoreSum
    card.sgpaSum += totalGpSum
    card.passedSum += passedOrGrace
    if (submissionStatus === 'submitted') card.submittedCount++
    else if (submissionStatus === 'draft') card.draftCount++
    else card.pendingCount++
  }

  const facultyScorecards: FacultySummaryCard[] = Array.from(summaryMap.values()).map((c) => ({
    facultyId: c.facultyId,
    facultyName: c.facultyName,
    facultyEmail: c.facultyEmail,
    departmentName: c.departmentName,
    coursesCount: c.coursesCount,
    divisions: Array.from(c.divisions).sort(),
    evaluatedStudents: c.evaluatedStudents,
    averageScore: c.evaluatedStudents > 0 ? round1(c.scoreSum / c.evaluatedStudents) : 0,
    averageSgpa: c.evaluatedStudents > 0 ? round2(c.sgpaSum / c.evaluatedStudents) : 0,
    passRatePercentage: c.evaluatedStudents > 0 ? round1((c.passedSum / c.evaluatedStudents) * 100) : 0,
    submittedCount: c.submittedCount,
    draftCount: c.draftCount,
    pendingCount: c.pendingCount,
  }))

  const totalEvaluatedAllocations = outcomes.filter((o) => o.evaluatedCount > 0)
  const overallAvgScore =
    totalEvaluatedAllocations.length > 0
      ? round1(totalEvaluatedAllocations.reduce((s, o) => s + o.classAverageScore, 0) / totalEvaluatedAllocations.length)
      : 0
  const overallPassRate =
    totalEvaluatedAllocations.length > 0
      ? round1(totalEvaluatedAllocations.reduce((s, o) => s + o.passRatePercentage, 0) / totalEvaluatedAllocations.length)
      : 0

  return {
    summary: {
      totalFaculty: facultyScorecards.length,
      totalAllocations: outcomes.length,
      submittedCount: outcomes.filter((o) => o.submissionStatus === 'submitted').length,
      overallAvgScore,
      overallPassRate,
    },
    facultyScorecards,
    outcomes,
    departments,
    semesterNames: semesters.map((s) => s.name),
    divisions: Array.from(divisionSet).sort(),
  }
}

function escapeCsv(val: string | number): string {
  return `"${String(val).replace(/"/g, '""')}"`
}

export async function exportAnalyticsCsv(
  type: 'subjects' | 'faculty',
  filters: {
    departmentId?: string
    programId?: string
    semesterId?: string
    semesterName?: string
    division?: string
  },
  user: CurrentUser,
): Promise<{ csv: string; filename: string }> {
  const datestamp = new Date().toISOString().slice(0, 10)
  if (type === 'subjects') {
    const data = await getSubjectAnalytics(filters, user)
    const headers = [
      'Department',
      'Program',
      'Semester',
      'Subject Code',
      'Subject Name',
      'Credits',
      'Enrolled',
      'Appeared',
      'Internal Avg (/30)',
      'Mid-Sem Avg (/20)',
      'End-Sem Avg (/50)',
      'Total Avg (/100)',
      'Highest',
      'Lowest',
      'Passed',
      'Grace',
      'Failed',
      'Pass %',
      'Status',
    ]
    const rows = data.subjects.map((s) => [
      s.departmentName,
      `${s.programCode} - ${s.programName}`,
      s.semesterName,
      s.subjectCode,
      s.subjectName,
      s.credits,
      s.totalEnrolled,
      s.appearedCount,
      s.internalAvg,
      s.midSemAvg,
      s.endSemAvg,
      s.averageTotal,
      s.highestTotal,
      s.lowestTotal,
      s.passedCount,
      s.graceCount,
      s.failedCount,
      `${s.passPercentage}%`,
      s.isBottleneck ? 'Bottleneck Alert' : 'Healthy',
    ])
    const csv = [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n')
    return { csv, filename: `lj-subject-marks-analytics-${datestamp}.csv` }
  }

  const data = await getFacultyPerformance(filters, user)
  const headers = [
    'Faculty Name',
    'Faculty Email',
    'Department',
    'Program',
    'Semester',
    'Subject Code',
    'Subject Name',
    'Division',
    'Assigned Students',
    'Evaluated',
    'Class Avg (/100)',
    'Avg SGPA',
    'Pass Rate %',
    'Top Grades (O/A+/A)',
    'Failed (F)',
    'Submission Status',
  ]
  const rows = data.outcomes.map((o) => [
    o.facultyName,
    o.facultyEmail,
    o.departmentName,
    `${o.programCode} - ${o.programName}`,
    o.semesterName,
    o.subjectCode,
    o.subjectName,
    o.division,
    o.assignedStudents,
    o.evaluatedCount,
    o.classAverageScore,
    o.averageSgpa.toFixed(2),
    `${o.passRatePercentage}%`,
    o.topGradesCount,
    o.failCount,
    o.submissionStatus.toUpperCase(),
  ])
  const csv = [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n')
  return { csv, filename: `lj-faculty-performance-${datestamp}.csv` }
}

export async function exportAnalyticsPdf(
  type: 'subjects' | 'faculty',
  filters: {
    departmentId?: string
    programId?: string
    semesterId?: string
    semesterName?: string
    division?: string
  },
  user: CurrentUser,
): Promise<{ pdf: Buffer; filename: string }> {
  const datestamp = new Date().toISOString().slice(0, 10)
  const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' })
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
  })

  doc.fontSize(15).fillColor('#0f172a').text('LJ UNIVERSITY — ACADEMIC ANALYTICS SUMMARY')
  doc.moveDown(0.2)
  doc
    .fontSize(9)
    .fillColor('#64748b')
    .text(
      `${type === 'subjects' ? 'Subject-Wise Marks Analytics' : 'Faculty Performance Scorecard'}  |  Generated: ${new Date().toLocaleString()}`,
    )
  doc.moveDown(0.6)

  if (type === 'subjects') {
    const data = await getSubjectAnalytics(filters, user)
    doc
      .fontSize(10)
      .fillColor('#0f172a')
      .text(
        `Evaluated Subjects: ${data.summary.evaluatedSubjects}/${data.summary.totalSubjects}   |   Average Score: ${data.summary.overallAvg}/100   |   Subject Pass Rate: ${data.summary.overallPassRate}%   |   Cohort Clear Pass Rate: ${data.summary.cohortClearPassRate}%   |   Bottlenecks: ${data.summary.bottleneckCount}`,
      )
    doc.moveDown(0.7)
    doc.fontSize(8.5).fillColor('#334155')
    for (const s of data.subjects.slice(0, 45)) {
      doc.text(
        `${s.subjectCode.padEnd(8)} ${s.subjectName.slice(0, 34).padEnd(36)} ${s.programCode.padEnd(9)} Int:${String(s.internalAvg).padEnd(5)} Mid:${String(s.midSemAvg).padEnd(5)} End:${String(s.endSemAvg).padEnd(5)} Avg:${String(s.averageTotal).padEnd(5)} Pass:${s.passPercentage}%${s.isBottleneck ? ' [BOTTLENECK]' : ''}`,
      )
    }
    doc.end()
    return { pdf: await done, filename: `lj-subject-marks-analytics-${datestamp}.pdf` }
  }

  const data = await getFacultyPerformance(filters, user)
  doc
    .fontSize(10)
    .fillColor('#0f172a')
    .text(
      `Faculty Members: ${data.summary.totalFaculty}   |   Allocations: ${data.summary.totalAllocations}   |   Class Avg: ${data.summary.overallAvgScore}/100   |   Subject Pass Rate: ${data.summary.overallPassRate}%   |   Submitted: ${data.summary.submittedCount}`,
    )
  doc.moveDown(0.7)
  doc.fontSize(8.5).fillColor('#334155')
  for (const o of data.outcomes.slice(0, 45)) {
    doc.text(
      `${o.facultyName.slice(0, 22).padEnd(24)} ${o.subjectCode.padEnd(8)} ${o.division.padEnd(6)} ${o.programCode.padEnd(9)} Avg:${String(o.classAverageScore).padEnd(5)} SGPA:${o.averageSgpa.toFixed(2).padEnd(5)} Pass:${String(o.passRatePercentage).padEnd(5)}% Status:${o.submissionStatus.toUpperCase()}`,
    )
  }
  doc.end()
  return { pdf: await done, filename: `lj-faculty-performance-${datestamp}.pdf` }
}
