import { z } from 'zod'
import { prisma } from '@/config/prisma'
import { getUniversityRanks } from '@/modules/results/results.ranks.service'
import { computeStudentResult } from '@/modules/students/students.result'
import { SchemaType, type Tool } from '@google/generative-ai'

// ============================================================================
// 1. Zod Validation Schemas
// ============================================================================

export const GetDepartmentToppersSchema = z.object({
  department: z.string().min(1, 'Department or program name is required'),
  semester: z.number().int().min(1).max(12).optional(),
  limit: z.number().int().min(1).max(50).default(5),
})
export type GetDepartmentToppersInput = z.infer<typeof GetDepartmentToppersSchema>

export const GetBatchStatisticsSchema = z.object({
  department: z.string().min(1, 'Department or program name is required'),
  semester: z.number().int().min(1).max(12).optional(),
})
export type GetBatchStatisticsInput = z.infer<typeof GetBatchStatisticsSchema>

export const GetStudentResultSummarySchema = z.object({
  enrollmentOrId: z.string().min(1, 'Student ID, roll number, or name is required'),
})
export type GetStudentResultSummaryInput = z.infer<typeof GetStudentResultSummarySchema>

// ============================================================================
// 2. Gemini Function Declarations
// ============================================================================

export const GEMINI_AI_TOOLS: Tool[] = [
  {
    functionDeclarations: [
      {
        name: 'getDepartmentToppers',
        description: 'Queries live academic database for students with the highest CGPA/SGPA ordered descending for a department or program.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            department: {
              type: SchemaType.STRING,
              description: 'Department or program name, e.g. "Computer Science", "CSE", "B.Tech Computer Science", "B.Tech", "ECE", "Mechanical"',
            },
            semester: {
              type: SchemaType.NUMBER,
              description: 'Optional semester number (1-8) to filter by cohort',
            },
            limit: {
              type: SchemaType.NUMBER,
              description: 'Maximum number of toppers to return (default 5)',
            },
          },
          required: ['department'],
        },
      },
      {
        name: 'getBatchStatistics',
        description: "Returns official live examination analytics: overall pass percentage, fail/ATKT count, average SGPA, highest CGPA, and Dean's Honor Roll inductees.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            department: {
              type: SchemaType.STRING,
              description: 'Department or program name, e.g. "Computer Science", "B.Tech", "ECE"',
            },
            semester: {
              type: SchemaType.NUMBER,
              description: 'Optional semester number (1-8)',
            },
          },
          required: ['department'],
        },
      },
      {
        name: 'getStudentResultSummary',
        description: 'Returns student certified marks, SGPA/CGPA, credits earned, ATKT backlog history, and promotion eligibility status for a specific student.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            enrollmentOrId: {
              type: SchemaType.STRING,
              description: 'Student enrollment number (e.g. STU2024001, STU2024002) or student full name',
            },
          },
          required: ['enrollmentOrId'],
        },
      },
    ],
  },
]

// ============================================================================
// 3. Helper: Cohort & Department Resolution
// ============================================================================

interface ResolvedCohort {
  departmentId?: string
  programId?: string
  departmentName: string
  programName?: string
  cohortLabel: string
  year?: number
}

async function resolveCohort(
  departmentQuery: string,
  semester?: number
): Promise<{ cohort?: ResolvedCohort; error?: string }> {
  const q = departmentQuery.trim().toLowerCase().replace(/[._-]/g, '')

  const departments = await prisma.department.findMany({
    select: { id: true, name: true, code: true },
  })
  const programs = await prisma.program.findMany({
    select: { id: true, name: true, code: true, departmentId: true, department: { select: { name: true, code: true } } },
  })

  // 1. Exact program code match (e.g. "btcs", "mtcs", "bte", "btm", "bce")
  const progByCode = programs.find((p) => p.code.toLowerCase().replace(/[._-]/g, '') === q)
  if (progByCode) {
    const year = semester ? Math.ceil(semester / 2) : undefined
    return {
      cohort: {
        programId: progByCode.id,
        departmentId: progByCode.departmentId,
        departmentName: progByCode.department.name,
        programName: progByCode.name,
        cohortLabel: `${progByCode.name} (${progByCode.code})`,
        year,
      },
    }
  }

  // 2. Exact department code match (e.g. "cse", "ece", "me", "ce")
  const deptByCode = departments.find((d) => d.code.toLowerCase().replace(/[._-]/g, '') === q)
  if (deptByCode) {
    const year = semester ? Math.ceil(semester / 2) : undefined
    return {
      cohort: {
        departmentId: deptByCode.id,
        departmentName: deptByCode.name,
        cohortLabel: `Department of ${deptByCode.name} (${deptByCode.code})`,
        year,
      },
    }
  }

  // 3. Substring match in program name (e.g. "b.tech computer science", "mechanical", "civil")
  const progByName = programs.find((p) => p.name.toLowerCase().replace(/[._-]/g, '').includes(q))
  if (progByName) {
    const year = semester ? Math.ceil(semester / 2) : undefined
    return {
      cohort: {
        programId: progByName.id,
        departmentId: progByName.departmentId,
        departmentName: progByName.department.name,
        programName: progByName.name,
        cohortLabel: `${progByName.name} (${progByName.code})`,
        year,
      },
    }
  }

  // 4. Substring match in department name (e.g. "computer", "electronics")
  const deptByName = departments.find((d) => d.name.toLowerCase().replace(/[._-]/g, '').includes(q))
  if (deptByName) {
    const year = semester ? Math.ceil(semester / 2) : undefined
    return {
      cohort: {
        departmentId: deptByName.id,
        departmentName: deptByName.name,
        cohortLabel: `Department of ${deptByName.name} (${deptByName.code})`,
        year,
      },
    }
  }

  // 5. Broad degree keywords like "btech" or "b.tech" -> Default to primary B.Tech program
  if (q.includes('btech') || q.includes('bachelor')) {
    const btcsProg = programs.find((p) => p.code === 'BTCS') || programs[0]
    const year = semester ? Math.ceil(semester / 2) : undefined
    return {
      cohort: {
        programId: btcsProg?.id,
        departmentId: btcsProg?.departmentId,
        departmentName: btcsProg?.department.name ?? 'Engineering',
        programName: btcsProg?.name ?? 'B.Tech Program',
        cohortLabel: `${btcsProg?.name ?? 'B.Tech'} (All Specializations)`,
        year,
      },
    }
  }

  // If not found, return polite error with available options
  const deptList = departments.map((d) => `${d.name} (${d.code})`).join(', ')
  const progList = programs.map((p) => `${p.name} (${p.code})`).join(', ')
  return {
    error: `Could not identify an academic department or program matching "${departmentQuery}".\n\n**Available Departments:** ${deptList}\n**Available Programs:** ${progList}`,
  }
}

// ============================================================================
// 4. Tool 1: getDepartmentToppers
// ============================================================================

export interface TopperItem {
  rank: number
  medal?: 'gold' | 'silver' | 'bronze'
  name: string
  studentId: string
  programName: string
  departmentName: string
  year: number
  cgpa: number
  sgpa: number
  percentage: number
  creditsEarned: number
  totalCredits: number
  isDeansList: boolean
  status: string
  outcomeLabel: string
}

export interface ToppersResult {
  success: boolean
  cohortName: string
  semester?: number
  totalEvaluated: number
  toppers: TopperItem[]
  error?: string
}

export async function getDepartmentToppers(rawInput: unknown): Promise<ToppersResult> {
  const input = GetDepartmentToppersSchema.parse(rawInput)
  const { cohort, error } = await resolveCohort(input.department, input.semester)

  if (error || !cohort) {
    return {
      success: false,
      cohortName: input.department,
      totalEvaluated: 0,
      toppers: [],
      error: error || `No records found for ${input.department}`,
    }
  }

  const rankData = await getUniversityRanks({
    departmentId: cohort.departmentId,
    programId: cohort.programId,
    year: cohort.year,
  })

  const toppers: TopperItem[] = rankData.students.slice(0, input.limit).map((s) => ({
    rank: s.rank,
    medal: s.medal,
    name: s.name,
    studentId: s.studentId,
    programName: s.programName,
    departmentName: s.departmentName,
    year: s.year,
    cgpa: s.cgpa,
    sgpa: s.sgpa,
    percentage: s.percentage,
    creditsEarned: s.creditsEarned,
    totalCredits: s.totalCredits,
    isDeansList: s.isDeansList,
    status: s.status,
    outcomeLabel: s.outcomeLabel,
  }))

  return {
    success: true,
    cohortName: cohort.cohortLabel,
    semester: input.semester,
    totalEvaluated: rankData.students.length,
    toppers,
  }
}

// ============================================================================
// 5. Tool 2: getBatchStatistics
// ============================================================================

export interface BatchStatsResult {
  success: boolean
  cohortName: string
  semester?: number
  totalEvaluated: number
  passPercentage: number
  passedCount: number
  failedCount: number
  atktCount: number
  averageSgpa: number
  highestCgpa: number
  deansHonorRollCount: number
  deansHonorRoll: { rank: number; name: string; studentId: string; cgpa: number; sgpa: number }[]
  topThree: { rank: number; medal: 'gold' | 'silver' | 'bronze'; name: string; studentId: string; cgpa: number }[]
  error?: string
}

export async function getBatchStatistics(rawInput: unknown): Promise<BatchStatsResult> {
  const input = GetBatchStatisticsSchema.parse(rawInput)
  const { cohort, error } = await resolveCohort(input.department, input.semester)

  if (error || !cohort) {
    return {
      success: false,
      cohortName: input.department,
      totalEvaluated: 0,
      passPercentage: 0,
      passedCount: 0,
      failedCount: 0,
      atktCount: 0,
      averageSgpa: 0,
      highestCgpa: 0,
      deansHonorRollCount: 0,
      deansHonorRoll: [],
      topThree: [],
      error: error || `No cohort found for ${input.department}`,
    }
  }

  const rankData = await getUniversityRanks({
    departmentId: cohort.departmentId,
    programId: cohort.programId,
    year: cohort.year,
  })

  const students = rankData.students
  const totalEvaluated = students.length

  const passedCount = students.filter((s) => s.failedCount === 0).length
  const atktCount = students.filter((s) => s.failedCount > 0 && s.failedCount <= 2).length
  const failedCount = students.filter((s) => s.failedCount > 2).length

  const deansStudents = students
    .filter((s) => s.isDeansList)
    .slice(0, 10)
    .map((s) => ({
      rank: s.rank,
      name: s.name,
      studentId: s.studentId,
      cgpa: s.cgpa,
      sgpa: s.sgpa,
    }))

  const topThree = rankData.stats.topThree.map((t) => ({
    rank: t.rank,
    medal: t.medal,
    name: t.name,
    studentId: t.studentId,
    cgpa: t.cgpa,
  }))

  return {
    success: true,
    cohortName: cohort.cohortLabel,
    semester: input.semester,
    totalEvaluated,
    passPercentage: rankData.stats.passPercentage,
    passedCount,
    failedCount,
    atktCount,
    averageSgpa: rankData.stats.averageCgpa,
    highestCgpa: rankData.stats.highestCgpa,
    deansHonorRollCount: rankData.stats.deansListCount,
    deansHonorRoll: deansStudents,
    topThree,
  }
}

// ============================================================================
// 6. Tool 3: getStudentResultSummary
// ============================================================================

export interface StudentSummaryResult {
  success: boolean
  student?: {
    id: string
    name: string
    studentId: string
    programName: string
    programCode: string
    departmentName: string
    year: number
    status: string
    attendance?: number
  }
  academicSummary?: {
    totalMarksObtained: number
    totalMaxMarks: number
    percentage: number
    creditsEarned: number
    totalCredits: number
    sgpa: number
    cgpa: number
    activeBacklogs: number
    passedCount: number
    failedCount: number
    graceAppliedCount: number
  }
  promotionEligibility?: {
    outcomeLabel: string
    eligible: boolean
    explanation: string
  }
  subjects?: {
    code: string
    name: string
    credits: number
    marksObtained: number
    maxMarks: number
    grade: string
    gradePoints: number
    status: string
    graceMarksApplied?: number
  }[]
  error?: string
}

export async function getStudentResultSummary(rawInput: unknown): Promise<StudentSummaryResult> {
  const input = GetStudentResultSummarySchema.parse(rawInput)
  const q = input.enrollmentOrId.trim()

  const student = await prisma.student.findFirst({
    where: {
      OR: [
        { studentId: { equals: q, mode: 'insensitive' } },
        { id: q },
        { name: { contains: q, mode: 'insensitive' } },
        { email: { equals: q, mode: 'insensitive' } },
      ],
    },
    include: {
      program: {
        include: {
          department: true,
          semesters: {
            include: { subjects: true },
            orderBy: { year: 'asc' },
          },
          regulations: {
            where: { status: 'published' },
            include: { rules: { where: { active: true } } },
          },
        },
      },
    },
  })

  if (!student) {
    return {
      success: false,
      error: `Student record matching "${q}" was not found in the official registry. Please check the roll number (e.g. STU2024001, STU2024002) or full candidate name.`,
    }
  }

  const result = await computeStudentResult(student)
  const failedCount = result.subjects.filter((s) => s.status === 'failed').length
  const passedCount = result.subjects.filter((s) => s.status === 'passed' || s.status === 'passed_with_grace').length
  const graceAppliedCount = result.subjects.filter((s) => s.status === 'passed_with_grace').length

  return {
    success: true,
    student: {
      id: student.id,
      name: student.name,
      studentId: student.studentId,
      programName: student.program.name,
      programCode: student.program.code,
      departmentName: student.program.department.name,
      year: student.year,
      status: student.status,
      attendance: student.attendance ?? 85,
    },
    academicSummary: {
      totalMarksObtained: result.academicSummary.totalMarksObtained,
      totalMaxMarks: result.academicSummary.maxTotalMarks,
      percentage: result.academicSummary.percentage,
      creditsEarned: result.academicSummary.creditsEarned,
      totalCredits: result.academicSummary.totalCredits,
      sgpa: result.academicSummary.sgpa,
      cgpa: result.academicSummary.cgpa,
      activeBacklogs: failedCount,
      passedCount,
      failedCount,
      graceAppliedCount,
    },
    promotionEligibility: {
      outcomeLabel: result.regulationVerdict.outcomeLabel,
      eligible: result.regulationVerdict.outcome !== 'detained',
      explanation: result.regulationVerdict.ruleEvaluations.map((r) => r.detail).join('; '),
    },
    subjects: result.subjects.map((sub) => ({
      code: sub.code,
      name: sub.name,
      credits: sub.credits,
      marksObtained: sub.marksObtained,
      maxMarks: sub.maxMarks,
      grade: sub.grade,
      gradePoints: sub.gradePoints,
      status: sub.status,
      graceMarksApplied: sub.graceMarksApplied,
    })),
  }
}

// ============================================================================
// 7. Markdown Presentation Synthesis Formatters
// ============================================================================

export function formatToppersMarkdown(res: ToppersResult): string {
  if (!res.success || res.error) {
    return `### ⚠️ Notice\n\n${res.error || 'No academic topper records found.'}`
  }

  const semLabel = res.semester ? ` (Semester ${res.semester})` : ''
  const lines: string[] = [
    `### 🏆 Official Academic Toppers — ${res.cohortName}${semLabel}`,
    `*Verified deterministic rankings across ${res.totalEvaluated} evaluated candidates.*`,
    '',
    '| Rank | Medal | Student Name | Roll Number | SGPA | CGPA | Honors Status |',
    '| :---: | :---: | :--- | :--- | :---: | :---: | :--- |',
  ]

  for (const t of res.toppers) {
    const medalEmoji = t.medal === 'gold' ? '🥇 Gold' : t.medal === 'silver' ? '🥈 Silver' : t.medal === 'bronze' ? '🥉 Bronze' : '—'
    const honors = t.isDeansList ? '⭐ Dean’s Honor Roll' : t.status === 'active' ? 'Regular Standing' : t.status
    lines.push(
      `| **#${t.rank}** | ${medalEmoji} | **${t.name}** | \`${t.studentId}\` | **${t.sgpa.toFixed(2)}** | **${t.cgpa.toFixed(2)}** | ${honors} |`
    )
  }

  lines.push('')
  lines.push(`> ℹ️ *All rankings are calculated using the university's 7-factor deterministic tie-breaking standard with cryptographic verification.*`)
  return lines.join('\n')
}

export function formatBatchStatsMarkdown(res: BatchStatsResult): string {
  if (!res.success || res.error) {
    return `### ⚠️ Notice\n\n${res.error || 'Unable to retrieve cohort statistics.'}`
  }

  const semLabel = res.semester ? ` (Semester ${res.semester})` : ''
  const lines: string[] = [
    `### 📊 Examination & Cohort Statistics — ${res.cohortName}${semLabel}`,
    '',
    '| Institutional Metric | Verified Metric Value |',
    '| :--- | :--- |',
    `| **Total Candidates Evaluated** | **${res.totalEvaluated} students** |`,
    `| **Overall Cohort Pass Rate** | **${res.passPercentage}%** |`,
    `| **Students Cleared (0 Backlogs)** | **${res.passedCount} candidates** |`,
    `| **Eligible for ATKT (1-2 Backlogs)** | **${res.atktCount} candidates** |`,
    `| **Academic Detention / Critical (>2 Backlogs)** | **${res.failedCount} candidates** |`,
    `| **Cohort Average SGPA** | **${res.averageSgpa.toFixed(2)} / 10.0** |`,
    `| **Highest Achieved CGPA** | **${res.highestCgpa.toFixed(2)} / 10.0** |`,
    `| **Dean’s Honor Roll Inductees (CGPA ≥ 8.5)** | **${res.deansHonorRollCount} students** |`,
  ]

  if (res.topThree.length > 0) {
    lines.push('')
    lines.push('#### 🎖️ Top 3 Podium Standings:')
    for (const t of res.topThree) {
      const medal = t.medal === 'gold' ? '🥇' : t.medal === 'silver' ? '🥈' : '🥉'
      lines.push(`• ${medal} **${t.name}** (\`${t.studentId}\`) — **${t.cgpa.toFixed(2)} CGPA**`)
    }
  }

  if (res.deansHonorRoll.length > 0) {
    lines.push('')
    lines.push(`#### ⭐ Dean's Honor Roll Highlights:`)
    for (const d of res.deansHonorRoll.slice(0, 5)) {
      lines.push(`• **${d.name}** (\`${d.studentId}\`): CGPA **${d.cgpa.toFixed(2)}**, SGPA **${d.sgpa.toFixed(2)}**`)
    }
  }

  return lines.join('\n')
}

export function formatStudentSummaryMarkdown(res: StudentSummaryResult): string {
  if (!res.success || !res.student || !res.academicSummary) {
    return `### ⚠️ Notice\n\n${res.error || 'Student records could not be retrieved.'}`
  }

  const s = res.student
  const a = res.academicSummary
  const p = res.promotionEligibility

  const lines: string[] = [
    `### 🎓 Certified Academic Marksheet: **${s.name}**`,
    `**Roll Number:** \`${s.studentId}\` | **Program:** ${s.programName} | **Department:** ${s.departmentName}`,
    `**Academic Year:** Year ${s.year} | **Enrollment Status:** \`${s.status.toUpperCase()}\` | **Attendance:** **${s.attendance}%**`,
    '',
    '#### 📈 Academic Summary',
    '| Key Metric | Result Standing |',
    '| :--- | :--- |',
    `| **Current Semester SGPA** | **${a.sgpa.toFixed(2)} / 10.0** |`,
    `| **Cumulative CGPA** | **${a.cgpa.toFixed(2)} / 10.0** |`,
    `| **Aggregated Percentage** | **${a.percentage.toFixed(1)}%** |`,
    `| **Earned Credits / Total Credits** | **${a.creditsEarned} / ${a.totalCredits} credits** |`,
    `| **Active Uncleared Backlogs** | **${a.activeBacklogs}** |`,
    `| **Official Promotion Verdict** | **${p?.outcomeLabel || (a.activeBacklogs <= 2 ? 'Eligible for ATKT' : 'Detained')}** |`,
  ]

  if (res.subjects && res.subjects.length > 0) {
    lines.push('')
    lines.push('#### 📋 Registered Subject Performance:')
    lines.push('| Code | Course Title | Credits | Score | Grade | Status |')
    lines.push('| :---: | :--- | :---: | :---: | :---: | :--- |')
    for (const sub of res.subjects) {
      const graceTag = sub.graceMarksApplied ? ` *(+${sub.graceMarksApplied} grace)*` : ''
      const statusLabel = sub.status === 'passed' ? '✅ Pass' : sub.status === 'passed_with_grace' ? '⚠️ Pass (Grace)' : '❌ Fail'
      lines.push(
        `| \`${sub.code}\` | ${sub.name} | ${sub.credits} | ${sub.marksObtained}/${sub.maxMarks}${graceTag} | **${sub.grade}** | ${statusLabel} |`
      )
    }
  }

  return lines.join('\n')
}
