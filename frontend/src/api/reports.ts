import { apiClient } from './client'
import type { ReportFormat, ReportSummary, ReportType } from '@/types'

export { triggerBlobDownload } from '@/utils/download'

export interface GenerateReportInput {
  reportType: ReportType
  programId: string
  regulationId: string
  format: ReportFormat
}

export async function generate(input: GenerateReportInput): Promise<ReportSummary> {
  const res = await apiClient.post<{ success: true; data: ReportSummary }>('/reports/generate', input)
  return res.data.data
}

export async function list(): Promise<ReportSummary[]> {
  const res = await apiClient.get<{ success: true; data: ReportSummary[] }>('/reports')
  return res.data.data
}

export async function remove(id: string): Promise<void> {
  await apiClient.delete(`/reports/${id}`)
}

export interface DownloadedFile {
  blob: Blob
  filename: string
}

export async function download(id: string, fallbackFilename: string): Promise<DownloadedFile> {
  const res = await apiClient.get<Blob>(`/reports/${id}/download`, { responseType: 'blob' })
  const disposition = res.headers['content-disposition'] as string | undefined
  const match = disposition?.match(/filename="([^"]+)"/)
  return { blob: res.data, filename: match?.[1] ?? fallbackFilename }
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
  internalAvg: number
  midSemAvg: number
  endSemAvg: number
  externalAvg: number
  averageTotal: number
  highestTotal: number
  lowestTotal: number
  passedCount: number
  graceCount: number
  failedCount: number
  passPercentage: number
  isBottleneck: boolean
}

export interface SubjectAnalyticsResponse {
  summary: {
    totalSubjects: number
    evaluatedSubjects: number
    overallAvg: number
    overallPassRate: number
    cohortClearPassRate?: number
    bottleneckCount: number
  }
  subjects: SubjectAnalyticsRow[]
  departments: { id: string; name: string; code: string }[]
  programs: {
    id: string
    name: string
    code: string
    departmentId: string
    semesters: { id: string; name: string; year: number }[]
  }[]
  semesterNames: string[]
  divisions: string[]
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
  topGradesCount: number
  failCount: number
  submissionStatus: 'pending' | 'draft' | 'submitted'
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

export interface FacultyPerformanceResponse {
  summary: {
    totalFaculty: number
    totalAllocations: number
    submittedCount: number
    overallAvgScore: number
    overallPassRate: number
  }
  facultyScorecards: FacultySummaryCard[]
  outcomes: FacultyCourseOutcome[]
  departments: { id: string; name: string; code: string }[]
  semesterNames: string[]
  divisions: string[]
}

export async function getSubjectAnalytics(params?: {
  departmentId?: string
  programId?: string
  semesterId?: string
  semesterName?: string
  division?: string
}): Promise<SubjectAnalyticsResponse> {
  const res = await apiClient.get<{ success: true; data: SubjectAnalyticsResponse }>('/reports/analytics/subjects', {
    params,
  })
  return res.data.data
}

export async function getFacultyPerformance(params?: {
  departmentId?: string
  semesterName?: string
  division?: string
}): Promise<FacultyPerformanceResponse> {
  const res = await apiClient.get<{ success: true; data: FacultyPerformanceResponse }>('/reports/analytics/faculty', {
    params,
  })
  return res.data.data
}

export async function exportAnalytics(
  type: 'subjects' | 'faculty',
  params?: {
    departmentId?: string
    programId?: string
    semesterId?: string
    semesterName?: string
    division?: string
    format?: 'csv' | 'pdf'
  },
): Promise<DownloadedFile> {
  const res = await apiClient.get<Blob>('/reports/analytics/export', {
    params: { type, ...params },
    responseType: 'blob',
  })
  const disposition = res.headers['content-disposition'] as string | undefined
  const match = disposition?.match(/filename="([^"]+)"/)
  const ext = params?.format === 'pdf' ? 'pdf' : 'csv'
  return {
    blob: res.data,
    filename: match?.[1] ?? `lj-${type}-analytics-${new Date().toISOString().slice(0, 10)}.${ext}`,
  }
}

