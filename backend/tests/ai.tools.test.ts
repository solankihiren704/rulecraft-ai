import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock prisma and ranking / student result modules so tests run in isolation
// without requiring a live database connection (consistent with vitest.config.mts)
vi.mock('@/config/prisma', () => ({
  prisma: {
    department: {
      findMany: vi.fn(),
    },
    program: {
      findMany: vi.fn(),
    },
    student: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    regulation: {
      findMany: vi.fn(),
    },
  },
}))

vi.mock('@/modules/results/results.ranks.service', () => ({
  getUniversityRanks: vi.fn(),
}))

vi.mock('@/modules/students/students.result', () => ({
  computeStudentResult: vi.fn(),
}))

import { prisma } from '@/config/prisma'
import { getUniversityRanks } from '@/modules/results/results.ranks.service'
import { computeStudentResult } from '@/modules/students/students.result'
import {
  getDepartmentToppers,
  getBatchStatistics,
  getStudentResultSummary,
  formatToppersMarkdown,
  formatBatchStatsMarkdown,
  formatStudentSummaryMarkdown,
} from '../src/modules/ai/ai.tools'
import { askAiAssistant } from '../src/modules/ai/ai.service'

describe('AI Tools & Dual-Mode Agent', () => {
  const mockUser = {
    id: 'user-test-01',
    role: 'super_admin' as const,
    departmentId: null,
  }

  const mockDepartments = [
    { id: 'dept-1', name: 'Computer Science', code: 'CSE' },
    { id: 'dept-2', name: 'Electronics', code: 'ECE' },
  ]

  const mockPrograms = [
    {
      id: 'prog-1',
      name: 'B.Tech Computer Science',
      code: 'BTCS',
      departmentId: 'dept-1',
      department: { name: 'Computer Science', code: 'CSE' },
    },
  ]

  const mockRankListResponse = {
    stats: {
      totalEvaluated: 12,
      averageCgpa: 8.42,
      highestCgpa: 9.75,
      medianCgpa: 8.35,
      passPercentage: 91.7,
      deansListCount: 4,
      probationCount: 1,
      topThree: [
        { rank: 1, medal: 'gold' as const, name: 'Rajesh Kumar', studentId: 'STU2024001', cgpa: 9.75 },
        { rank: 2, medal: 'silver' as const, name: 'Ananya Patel', studentId: 'STU2024003', cgpa: 9.35 },
      ],
    },
    students: [
      {
        rank: 1,
        percentile: 100,
        medal: 'gold' as const,
        isDeansList: true,
        isProbationWatch: false,
        studentId: 'STU2024001',
        dbId: 'stu-1',
        name: 'Rajesh Kumar',
        email: 'rajesh.kumar@university.edu',
        departmentName: 'Computer Science',
        departmentCode: 'CSE',
        programName: 'B.Tech Computer Science',
        programCode: 'BTCS',
        year: 4,
        status: 'active',
        cgpa: 9.75,
        sgpa: 9.8,
        percentage: 92.5,
        creditsEarned: 160,
        totalCredits: 160,
        failedCount: 0,
        outcomeLabel: 'PROMOTED WITH DISTINCTION',
      },
      {
        rank: 2,
        percentile: 91.7,
        medal: 'silver' as const,
        isDeansList: true,
        isProbationWatch: false,
        studentId: 'STU2024003',
        dbId: 'stu-2',
        name: 'Ananya Patel',
        email: 'ananya.patel@university.edu',
        departmentName: 'Computer Science',
        departmentCode: 'CSE',
        programName: 'B.Tech Computer Science',
        programCode: 'BTCS',
        year: 2,
        status: 'active',
        cgpa: 9.35,
        sgpa: 9.4,
        percentage: 88.0,
        creditsEarned: 80,
        totalCredits: 80,
        failedCount: 0,
        outcomeLabel: 'PROMOTED TO NEXT YEAR',
      },
    ],
    programs: [{ id: 'prog-1', name: 'B.Tech Computer Science', code: 'BTCS' }],
    years: [1, 2, 3, 4],
  }

  const mockStudent = {
    id: 'stu-1',
    name: 'Rajesh Kumar',
    email: 'rajesh.kumar@university.edu',
    studentId: 'STU2024001',
    programId: 'prog-1',
    year: 4,
    status: 'active' as const,
    gpa: 3.8,
    attendance: 88,
    enrollDate: new Date('2020-08-15'),
    program: {
      name: 'B.Tech Computer Science',
      code: 'BTCS',
      department: { name: 'Computer Science', code: 'CSE' },
      semesters: [],
      regulations: [],
    },
  }

  const mockComputedResult = {
    student: {
      id: 'stu-1',
      name: 'Rajesh Kumar',
      studentId: 'STU2024001',
      email: 'rajesh.kumar@university.edu',
      programName: 'B.Tech Computer Science',
      programCode: 'BTCS',
      departmentName: 'Computer Science',
      year: 4,
      semesterName: 'Semester 8',
      status: 'active',
      enrollDate: '2020-08-15',
      attendance: 88,
    },
    academicSummary: {
      totalMarksObtained: 370,
      maxTotalMarks: 400,
      percentage: 92.5,
      sgpa: 9.8,
      cgpa: 9.75,
      totalCredits: 160,
      creditsEarned: 160,
    },
    subjects: [
      {
        code: 'CS101',
        name: 'Programming Fundamentals',
        credits: 4,
        maxMarks: 100,
        marksObtained: 92,
        grade: 'O',
        gradePoints: 10,
        status: 'passed' as const,
      },
    ],
    regulationVerdict: {
      regulationName: 'Academic Performance Policy 2024',
      regulationCode: 'AP-2024-001',
      outcome: 'distinction' as const,
      outcomeLabel: 'PROMOTED WITH DISTINCTION',
      ruleEvaluations: [{ ruleName: 'Minimum CGPA for Distinction', ruleType: 'grading', passed: true, detail: 'Met requirement' }],
    },
    verification: {
      token: 'tok-123',
      verificationUrl: 'http://localhost:5173/verify/tok-123',
      qrCodeDataUrl: 'data:image/png;base64,abc',
      issuedAt: '2026-10-27T00:00:00.000Z',
      issuer: 'LJ University',
      certificateNo: 'CERT-001',
    },
    publicationStatus: 'published' as const,
    generatedAt: '2026-10-27T00:00:00.000Z',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.department.findMany).mockResolvedValue(mockDepartments as never)
    vi.mocked(prisma.program.findMany).mockResolvedValue(mockPrograms as never)
    vi.mocked(prisma.regulation.findMany).mockResolvedValue([
      {
        id: 'reg-1',
        name: 'Academic Performance Policy 2024',
        code: 'AP-2024-001',
        rules: [{ id: 'r1', name: 'Minimum 75% Attendance', type: 'attendance', outcome: 'ELIGIBLE_FOR_EXAM', conditionTree: { value: '75' } }],
        program: mockPrograms[0],
      },
    ] as never)
    vi.mocked(getUniversityRanks).mockResolvedValue(mockRankListResponse as never)
    vi.mocked(prisma.student.findFirst).mockImplementation((args) => {
      const q = (args as { where?: { OR?: { studentId?: { equals?: string } }[] } })?.where?.OR?.[0]?.studentId?.equals
      if (q === 'STU2024001') return Promise.resolve(mockStudent as never)
      return Promise.resolve(null as never)
    })
    vi.mocked(computeStudentResult).mockResolvedValue(mockComputedResult as never)
  })

  describe('getDepartmentToppers', () => {
    it('queries toppers for B.Tech with deterministic descending ranks', async () => {
      const res = await getDepartmentToppers({ department: 'B.Tech', limit: 5 })
      expect(res.success).toBe(true)
      expect(res.totalEvaluated).toBe(2)
      expect(res.toppers.length).toBe(2)

      const first = res.toppers[0]
      expect(first.rank).toBe(1)
      expect(first.medal).toBe('gold')
      expect(first.name).toBe('Rajesh Kumar')
      expect(first.studentId).toBe('STU2024001')
      expect(first.cgpa).toBe(9.75)

      const md = formatToppersMarkdown(res)
      expect(md).toContain('Official Academic Toppers')
      expect(md).toContain('Rank')
      expect(md).toContain('Medal')
      expect(md).toContain('STU2024001')
      expect(md).toContain('🥇 Gold')
    })

    it('returns a polite error when querying an unknown department', async () => {
      const res = await getDepartmentToppers({ department: 'QuantumAstrophysics' })
      expect(res.success).toBe(false)
      expect(res.error).toContain('Could not identify an academic department or program')
      const md = formatToppersMarkdown(res)
      expect(md).toContain('Could not identify')
    })
  })

  describe('getBatchStatistics', () => {
    it('retrieves cohort statistics for Computer Science', async () => {
      const res = await getBatchStatistics({ department: 'Computer Science' })
      expect(res.success).toBe(true)
      expect(res.totalEvaluated).toBe(2)
      expect(res.passPercentage).toBe(91.7)
      expect(res.highestCgpa).toBe(9.75)

      const md = formatBatchStatsMarkdown(res)
      expect(md).toContain('Examination & Cohort Statistics')
      expect(md).toContain('Total Candidates Evaluated')
      expect(md).toContain('Overall Cohort Pass Rate')
      expect(md).toContain('Top 3 Podium Standings')
    })
  })

  describe('getStudentResultSummary', () => {
    it('retrieves certified marksheet and promotion verdict for STU2024001', async () => {
      const res = await getStudentResultSummary({ enrollmentOrId: 'STU2024001' })
      expect(res.success).toBe(true)
      expect(res.student?.name).toBe('Rajesh Kumar')
      expect(res.student?.studentId).toBe('STU2024001')
      expect(res.academicSummary?.totalCredits).toBe(160)
      expect(res.promotionEligibility?.outcomeLabel).toBe('PROMOTED WITH DISTINCTION')

      const md = formatStudentSummaryMarkdown(res)
      expect(md).toContain('Certified Academic Marksheet: **Rajesh Kumar**')
      expect(md).toContain('STU2024001')
      expect(md).toContain('Registered Subject Performance')
      expect(md).toContain('CS101')
    })

    it('handles non-existent roll numbers gracefully', async () => {
      const res = await getStudentResultSummary({ enrollmentOrId: 'STU9999999' })
      expect(res.success).toBe(false)
      expect(res.error).toContain('was not found')
    })
  })

  describe('askAiAssistant Orchestrator', () => {
    it('routes "who is the topper of btech?" to live database toppers', async () => {
      const res = await askAiAssistant({ message: 'who is the topper of btech?' }, mockUser)
      expect(res.reply).toContain('Official Academic Toppers')
      expect(res.reply).toContain('Rajesh Kumar')
      expect(res.reply).toContain('STU2024001')
      expect(res.suggestedQuestions).toBeDefined()
    })

    it('routes "batch statistics for cse" to live cohort analytics', async () => {
      const res = await askAiAssistant({ message: 'What are the batch statistics for CSE?' }, mockUser)
      expect(res.reply).toContain('Examination & Cohort Statistics')
      expect(res.reply).toContain('Total Candidates Evaluated')
      expect(res.reply).toContain('91.7%')
    })

    it('routes "result of STU2024001" to student summary', async () => {
      const res = await askAiAssistant({ message: 'show marks of STU2024001' }, mockUser)
      expect(res.reply).toContain('Certified Academic Marksheet')
      expect(res.reply).toContain('Rajesh Kumar')
      expect(res.reply).toContain('STU2024001')
    })

    it('routes policy questions to academic regulations', async () => {
      const res = await askAiAssistant({ message: 'What is the minimum attendance required?' }, mockUser)
      expect(res.reply).toContain('Attendance')
      expect(res.reply).toContain('75%')
    })
  })
})
