import { apiClient } from './client'
import type { ResultWorkflowRecord } from './students'

export interface GradebookStudentRow {
  studentId: string
  studentCode: string
  studentName: string
  email: string
  division?: string
  subjectCode: string
  subjectName: string
  internalMarks: number
  midSemMarks: number
  endSemMarks: number
  totalMarks: number
  grade: string
  gradePoints: number
  status: 'passed' | 'passed_with_grace' | 'failed' | 'pending'
  marksEntered?: boolean
  graceMarksApplied?: number
  attendance?: number
  updatedAt: string
  updatedBy: string
  isCustomSaved: boolean
}

export interface SubjectMarksSummary {
  appearedCount: number
  internalAvg: number
  midSemAvg: number
  endSemAvg: number
  totalAvg: number
  highest: number
  lowest: number
  passRate: number
  failedCount: number
}

export interface GradebookMatrixResponse {
  departments: { id: string; name: string; code: string }[]
  selectedDepartment: { id: string; name: string; code: string } | null
  programs: { id: string; name: string; code: string; departmentId: string; department: string }[]
  semesters: { id: string; name: string; year: number }[]
  subjects: { id: string; code: string; name: string; credits: number }[]
  divisions: string[]
  selectedDivision: string
  assignedFaculty: { id: string; name: string; email: string } | null
  selectedRegulation?: { id: string; code: string; name: string } | null
  submissionStatus: 'pending' | 'draft' | 'submitted'
  subjectSummary: SubjectMarksSummary
  selectedProgram: { id: string; name: string; code: string; departmentId: string; departmentName: string } | null
  selectedSemester: { id: string; name: string; year: number } | null
  selectedSubject: { id: string; code: string; name: string; credits: number } | null
  students: GradebookStudentRow[]
}

export interface SaveGradebookPayload {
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

export interface SaveGradebookResponse {
  success: true
  savedCount: number
  subjectCode: string
  updatedAt: string
  workflow?: ResultWorkflowRecord | null
}

export interface GradebookImportResponse {
  savedCount: number
  skippedCount: number
  errors: { row: number; reason: string }[]
  subjectCode: string
}

export async function getGradebookMatrix(params?: {
  departmentId?: string
  programId?: string
  semesterId?: string
  subjectCode?: string
  division?: string
}): Promise<GradebookMatrixResponse> {
  const res = await apiClient.get<{ success: true; data: GradebookMatrixResponse }>('/results/gradebook', {
    params,
  })
  return res.data.data
}

export async function saveGradebookMatrix(
  payload: SaveGradebookPayload
): Promise<SaveGradebookResponse> {
  const res = await apiClient.post<{ success: true; data: SaveGradebookResponse }>(
    '/results/gradebook/save',
    payload
  )
  return res.data.data
}

export async function downloadGradebookTemplate(params?: {
  departmentId?: string
  programId?: string
  semesterId?: string
  subjectCode?: string
  division?: string
}): Promise<{ blob: Blob; filename: string }> {
  const res = await apiClient.get<Blob>('/results/gradebook/template', {
    params,
    responseType: 'blob',
  })
  const disposition = res.headers['content-disposition'] as string | undefined
  const match = disposition?.match(/filename="([^"]+)"/)
  return { blob: res.data, filename: match?.[1] ?? 'gradebook-marks-sheet.xlsx' }
}

export async function importGradebookMarks(
  file: File,
  params: { programId: string; semesterId?: string; subjectCode: string; subjectName?: string }
): Promise<GradebookImportResponse> {
  const form = new FormData()
  form.append('file', file)
  form.append('programId', params.programId)
  if (params.semesterId) form.append('semesterId', params.semesterId)
  form.append('subjectCode', params.subjectCode)
  if (params.subjectName) form.append('subjectName', params.subjectName)

  const res = await apiClient.post<{ success: true; data: GradebookImportResponse }>(
    '/results/gradebook/import',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  )
  return res.data.data
}
