import { apiClient } from './client'

export interface FacultyAllocationItem {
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
  submissionStatus: 'pending' | 'draft' | 'submitted'
  submittedAt: string | null
  submittedBy: string | null
}

export interface AssignableFacultyUser {
  id: string
  name: string
  email: string
  role: string
  departmentId: string | null
  department: { name: string; code: string } | null
}

export async function listAllocations(params?: {
  departmentId?: string
  programId?: string
  semesterId?: string
  division?: string
}): Promise<FacultyAllocationItem[]> {
  const res = await apiClient.get<{ success: true; data: FacultyAllocationItem[] }>('/allocations', { params })
  return res.data.data
}

export async function listAssignableFaculty(departmentId?: string): Promise<AssignableFacultyUser[]> {
  const res = await apiClient.get<{ success: true; data: AssignableFacultyUser[] }>('/allocations/faculty', {
    params: departmentId ? { departmentId } : undefined,
  })
  return res.data.data
}

export async function upsertAllocation(input: {
  subjectId: string
  division: string
  facultyId: string
}): Promise<{
  id: string
  subjectId: string
  division: string
  facultyId: string
  facultyName: string
  facultyEmail: string
}> {
  const res = await apiClient.put<{
    success: true
    data: {
      id: string
      subjectId: string
      division: string
      facultyId: string
      facultyName: string
      facultyEmail: string
    }
  }>('/allocations', input)
  return res.data.data
}

export async function removeAllocation(id: string): Promise<void> {
  await apiClient.delete(`/allocations/${id}`)
}
