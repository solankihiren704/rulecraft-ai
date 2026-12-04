import { prisma } from '@/config/prisma'
import { computeStudentResult, type StudentResultData } from '@/modules/students/students.result'
import { getMarksIndexByStudent } from '@/modules/results/gradebook.store'
import { getWorkflowStatus } from '@/modules/results/results.workflow'
import { computeRuleSetFingerprint } from '@/utils/crypto'
import {
  getCachedRanksCohort,
  getInFlightRanksBuild,
  invalidateRankingsCache,
  setCachedRanksCohort,
  setInFlightRanksBuild,
} from './results.ranks.cache'

export interface RankedStudent {
  rank: number
  percentile: number
  medal?: 'gold' | 'silver' | 'bronze'
  isDeansList: boolean
  isProbationWatch: boolean
  studentId: string // Roll number e.g. STU-CSE-001
  dbId: string
  name: string
  email: string
  departmentName: string
  departmentCode: string
  programName: string
  programCode: string
  year: number
  status: string
  cgpa: number
  sgpa: number
  percentage: number
  creditsEarned: number
  totalCredits: number
  failedCount: number
  outcomeLabel: string
}

export interface RankListStats {
  totalEvaluated: number
  averageCgpa: number
  highestCgpa: number
  medianCgpa: number
  passPercentage: number
  deansListCount: number
  probationCount: number
  topThree: {
    rank: number
    medal: 'gold' | 'silver' | 'bronze'
    name: string
    studentId: string
    cgpa: number
    percentage: number
    programName: string
  }[]
}

export interface RankListResponse {
  stats: RankListStats
  students: RankedStudent[]
  programs: { id: string; name: string; code: string }[]
  years: number[]
  computedAt: string
  cached: boolean
}

interface ComputedStudentItem {
  student: {
    id: string
    studentId: string
    name: string
    email: string
    year: number
    status: string
    programId: string
    program: {
      id: string
      name: string
      code: string
      departmentId: string
      department: { id: string; name: string; code: string }
    }
  }
  result: StudentResultData
}

interface CohortCachePayload {
  computedAt: string
  items: ComputedStudentItem[]
  programs: { id: string; name: string; code: string }[]
}

async function buildCohortSnapshot(): Promise<CohortCachePayload> {
  const students = await prisma.student.findMany({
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

  const marksIndex = getMarksIndexByStudent()
  const defaultWorkflowStatus = getWorkflowStatus('all').status
  const fingerprintByRegId = new Map<string, string>()

  const computedList: ComputedStudentItem[] = []
  for (const s of students) {
    const activeReg = s.program.regulations[0]
    let cachedFingerprint = ''
    if (activeReg) {
      let fp = fingerprintByRegId.get(activeReg.id)
      if (!fp) {
        fp = computeRuleSetFingerprint(activeReg.rules)
        fingerprintByRegId.set(activeReg.id, fp)
      }
      cachedFingerprint = fp
    }
    const preloadedMarks = marksIndex.get(s.id) ?? marksIndex.get(s.studentId) ?? {}
    const res = await computeStudentResult(s, {
      skipQrAndWorkflow: true,
      preloadedMarks,
      cachedFingerprint,
      defaultWorkflowStatus,
    })
    computedList.push({ student: s, result: res })
  }

  const allPrograms = await prisma.program.findMany({
    select: { id: true, name: true, code: true },
    orderBy: { name: 'asc' },
  })

  return {
    computedAt: new Date().toISOString(),
    items: computedList,
    programs: allPrograms,
  }
}

async function getOrBuildCohort(): Promise<{ payload: CohortCachePayload; cached: boolean }> {
  const existing = getCachedRanksCohort<CohortCachePayload['items'][number]>() as unknown as CohortCachePayload | null
  if (existing && Array.isArray(existing.items)) {
    return { payload: existing, cached: true }
  }

  let pending = getInFlightRanksBuild<CohortCachePayload['items'][number]>() as unknown as Promise<CohortCachePayload> | null
  if (!pending) {
    pending = buildCohortSnapshot()
      .then((snap) => {
        setCachedRanksCohort(snap as never)
        return snap
      })
      .finally(() => {
        setInFlightRanksBuild(null)
      })
    setInFlightRanksBuild(pending as never)
  }

  const payload = await pending
  return { payload, cached: false }
}

export async function warmUniversityRanksCache(): Promise<void> {
  try {
    await getOrBuildCohort()
  } catch {
    // Non-fatal on boot if DB isn't ready yet
  }
}

export async function recalculateUniversityRanks(filters: {
  programId?: string
  departmentId?: string
  year?: number
  search?: string
  filterType?: 'all' | 'deans_list' | 'probation'
} = {}): Promise<RankListResponse & { durationMs: number }> {
  const started = Date.now()
  invalidateRankingsCache()
  const result = await getUniversityRanks(filters)
  return {
    ...result,
    durationMs: Date.now() - started,
  }
}

export async function getUniversityRanks(filters: {
  programId?: string
  departmentId?: string
  year?: number
  search?: string
  filterType?: 'all' | 'deans_list' | 'probation'
}): Promise<RankListResponse> {
  const { programId, departmentId, year, search, filterType = 'all' } = filters
  const { payload, cached } = await getOrBuildCohort()

  const searchLower = search?.trim().toLowerCase()
  const computedList = payload.items.filter(({ student }) => {
    if (programId && student.programId !== programId) return false
    if (year && student.year !== year) return false
    if (departmentId && student.program.departmentId !== departmentId) return false
    if (searchLower) {
      const matches =
        student.name.toLowerCase().includes(searchLower) ||
        student.studentId.toLowerCase().includes(searchLower) ||
        student.email.toLowerCase().includes(searchLower)
      if (!matches) return false
    }
    return true
  })

  // Strict multi-level sort: Active status first, then CGPA desc, Percentage desc (tie-breaker 1), SGPA desc (tie-breaker 2), fewer backlogs, credits earned desc, deterministic studentId fallback
  computedList.sort((a, b) => {
    // 1. Active status first
    const aActive = a.student.status === 'active' ? 1 : 0
    const bActive = b.student.status === 'active' ? 1 : 0
    if (bActive !== aActive) return bActive - aActive

    // 2. Primary sort: CGPA desc
    if (b.result.academicSummary.cgpa !== a.result.academicSummary.cgpa) {
      return b.result.academicSummary.cgpa - a.result.academicSummary.cgpa
    }

    // 3. Tie-breaker 1: Percentage desc
    if (b.result.academicSummary.percentage !== a.result.academicSummary.percentage) {
      return b.result.academicSummary.percentage - a.result.academicSummary.percentage
    }

    // 4. Tie-breaker 2: SGPA desc
    if (b.result.academicSummary.sgpa !== a.result.academicSummary.sgpa) {
      return b.result.academicSummary.sgpa - a.result.academicSummary.sgpa
    }

    // 5. Backlogs asc (fewer failed subjects ranks higher)
    const aFails = a.result.subjects.filter((s) => s.status === 'failed').length
    const bFails = b.result.subjects.filter((s) => s.status === 'failed').length
    if (aFails !== bFails) return aFails - bFails

    // 6. Credits earned desc
    if (b.result.academicSummary.creditsEarned !== a.result.academicSummary.creditsEarned) {
      return b.result.academicSummary.creditsEarned - a.result.academicSummary.creditsEarned
    }

    // 7. Deterministic studentId fallback
    return a.student.studentId.localeCompare(b.student.studentId)
  })

  const totalCount = computedList.length

  const rankedStudents: RankedStudent[] = computedList.map((item, index) => {
    const rank = index + 1
    const percentile = totalCount > 0 ? Math.round(((totalCount - rank + 1) / totalCount) * 1000) / 10 : 100
    const failedSubjects = item.result.subjects.filter((s) => s.status === 'failed').length
    const isPending = item.result.regulationVerdict.outcome === 'pending'
    const isDeans = !isPending && item.result.academicSummary.cgpa >= 8.5 && failedSubjects === 0 && item.student.status === 'active'
    const isProbation = (!isPending && item.result.academicSummary.cgpa < 5.0) || failedSubjects > 0 || item.student.status === 'suspended'

    let medal: 'gold' | 'silver' | 'bronze' | undefined
    if (rank === 1) medal = 'gold'
    else if (rank === 2) medal = 'silver'
    else if (rank === 3) medal = 'bronze'

    return {
      rank,
      percentile,
      medal,
      isDeansList: isDeans,
      isProbationWatch: isProbation,
      studentId: item.student.studentId,
      dbId: item.student.id,
      name: item.student.name,
      email: item.student.email,
      departmentName: item.student.program.department.name,
      departmentCode: item.student.program.department.code,
      programName: item.student.program.name,
      programCode: item.student.program.code,
      year: item.student.year,
      status: item.student.status,
      cgpa: item.result.academicSummary.cgpa,
      sgpa: item.result.academicSummary.sgpa,
      percentage: item.result.academicSummary.percentage,
      creditsEarned: item.result.academicSummary.creditsEarned,
      totalCredits: item.result.academicSummary.totalCredits,
      failedCount: failedSubjects,
      outcomeLabel: item.result.regulationVerdict.outcomeLabel,
    }
  })

  // Summary statistics
  const totalEvaluated = rankedStudents.length
  const cgpaValues = rankedStudents.map((s) => s.cgpa)
  const averageCgpa =
    totalEvaluated > 0
      ? Math.round((cgpaValues.reduce((a, b) => a + b, 0) / totalEvaluated) * 100) / 100
      : 0
  const highestCgpa = totalEvaluated > 0 ? Math.max(...cgpaValues) : 0
  const medianCgpa =
    totalEvaluated > 0
      ? cgpaValues[Math.floor(totalEvaluated / 2)]
      : 0

  const deansListCount = rankedStudents.filter((s) => s.isDeansList).length
  const probationCount = rankedStudents.filter((s) => s.isProbationWatch).length
  const passedStudents = rankedStudents.filter((s) => s.failedCount === 0 && s.status === 'active').length
  const passPercentage =
    totalEvaluated > 0 ? Math.round((passedStudents / totalEvaluated) * 1000) / 10 : 0

  const topThree = rankedStudents.slice(0, 3).map((s) => ({
    rank: s.rank,
    medal: s.medal!,
    name: s.name,
    studentId: s.studentId,
    cgpa: s.cgpa,
    percentage: s.percentage,
    programName: s.programName,
  }))

  // Apply tab filter if requested
  let filteredStudents = rankedStudents
  if (filterType === 'deans_list') {
    filteredStudents = rankedStudents.filter((s) => s.isDeansList)
  } else if (filterType === 'probation') {
    filteredStudents = rankedStudents.filter((s) => s.isProbationWatch)
  }

  return {
    stats: {
      totalEvaluated,
      averageCgpa,
      highestCgpa,
      medianCgpa,
      passPercentage,
      deansListCount,
      probationCount,
      topThree,
    },
    students: filteredStudents,
    programs: payload.programs,
    years: [1, 2, 3, 4, 5],
    computedAt: payload.computedAt,
    cached,
  }
}

/**
 * Generate CSV text for university rank list export
 */
export async function exportRanksCsv(filters: {
  programId?: string
  departmentId?: string
  year?: number
}): Promise<string> {
  const result = await getUniversityRanks(filters)

  const headers = [
    'Rank',
    'Student ID',
    'Full Name',
    'Department',
    'Program',
    'Academic Year',
    'CGPA',
    'SGPA',
    'Percentage (%)',
    'Credits Earned',
    'Backlogs',
    'Honor / Standing',
    'Status',
  ]

  const rows = result.students.map((s) => {
    let honors = 'Standard'
    if (s.medal === 'gold') honors = 'Gold Medalist (Rank 1)'
    else if (s.medal === 'silver') honors = 'Silver Medalist (Rank 2)'
    else if (s.medal === 'bronze') honors = 'Bronze Medalist (Rank 3)'
    else if (s.isDeansList) honors = "Dean's Honor Roll (Top 5%)"
    else if (s.isProbationWatch) honors = 'Academic Probation Watchlist'

    return [
      s.rank,
      `"${s.studentId}"`,
      `"${s.name}"`,
      `"${s.departmentName}"`,
      `"${s.programName}"`,
      `Year ${s.year}`,
      s.cgpa.toFixed(2),
      s.sgpa.toFixed(2),
      `${s.percentage.toFixed(1)}%`,
      `${s.creditsEarned}/${s.totalCredits}`,
      s.failedCount,
      `"${honors}"`,
      `"${s.status.toUpperCase()}"`,
    ].join(',')
  })

  return [headers.join(','), ...rows].join('\n')
}
