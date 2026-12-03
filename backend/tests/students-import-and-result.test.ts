import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'

vi.mock('@/modules/results/gradebook.store', async () => {
  const actual = await vi.importActual<typeof import('../src/modules/results/gradebook.store')>(
    '../src/modules/results/gradebook.store',
  )
  return {
    ...actual,
    getAllStoredMarksForStudent: vi.fn(() => ({})),
  }
})

import { getAllStoredMarksForStudent } from '@/modules/results/gradebook.store'
import { buildImportTemplate, parseImportWorkbook } from '../src/modules/students/students.import'
import { computeStudentResult } from '../src/modules/students/students.result'

describe('Department/Program Excel Template & Real-Life Result Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('builds a 4-sheet department & program template with real subject columns', async () => {
    const buffer = await buildImportTemplate({
      selectedDepartmentName: 'School of Computer Applications & IT (LJICA)',
      selectedProgram: {
        code: 'BCA',
        name: 'Bachelor of Computer Applications',
        departmentCode: 'LJICA',
        departmentName: 'School of Computer Applications & IT (LJICA)',
        years: 3,
        subjects: [
          { code: 'BCA101', name: 'Programming in C', credits: 4, semesterName: 'Semester 1', semesterYear: 1 },
          { code: 'BCA102', name: 'Web Development Fundamentals', credits: 4, semesterName: 'Semester 1', semesterYear: 1 },
        ],
      },
      programs: [
        {
          code: 'BCA',
          name: 'Bachelor of Computer Applications',
          departmentCode: 'LJICA',
          departmentName: 'School of Computer Applications & IT (LJICA)',
          years: 3,
          subjects: [
            { code: 'BCA101', name: 'Programming in C', credits: 4, semesterName: 'Semester 1', semesterYear: 1 },
            { code: 'BCA102', name: 'Web Development Fundamentals', credits: 4, semesterName: 'Semester 1', semesterYear: 1 },
          ],
        },
      ],
      targetYear: 1,
    })

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Students & Marks',
      'Subject Marks (Detailed)',
      'Catalog Reference',
      'Instructions',
    ])

    const sheet1 = wb.getWorksheet('Students & Marks')!
    const headerValues = sheet1.getRow(4).values as string[]
    expect(headerValues).toContain('BCA101 - Programming in C (/100)')
    expect(headerValues).toContain('BCA102 - Web Development Fundamentals (/100)')

    // Sample row should skip automatically on import
    const parsedSampleOnly = await parseImportWorkbook(buffer, 'lj-student-marks-template-bca.xlsx')
    expect(parsedSampleOnly.rows).toHaveLength(0)
    expect(parsedSampleOnly.detailedMarks).toHaveLength(0)

    // Populate a real student with inline subject marks and verify parsing
    sheet1.getRow(6).getCell(1).value = 'Diya Shah'
    sheet1.getRow(6).getCell(2).value = 'diya.shah@ljku.edu.in'
    sheet1.getRow(6).getCell(3).value = '2026BCA010'
    sheet1.getRow(6).getCell(4).value = 'BCA'
    sheet1.getRow(6).getCell(7).value = 1
    sheet1.getRow(6).getCell(11).value = 84
    sheet1.getRow(6).getCell(12).value = 78

    const updatedBuf = Buffer.from(await wb.xlsx.writeBuffer())
    const parsed = await parseImportWorkbook(updatedBuf, 'bca-students.xlsx')
    expect(parsed.rows).toHaveLength(1)
    expect(parsed.rows[0].values.name).toBe('Diya Shah')
    expect(parsed.rows[0].subjectMarks).toEqual({ BCA101: 84, BCA102: 78 })
  })

  it('does not auto-generate fake marks when gradebook has no saved marks', async () => {
    vi.mocked(getAllStoredMarksForStudent).mockReturnValue({})

    const res = await computeStudentResult({
      id: 'stu-uuid-1',
      name: 'Diya Shah',
      studentId: '2026BCA010',
      email: 'diya.shah@ljku.edu.in',
      year: 1,
      status: 'active',
      gpa: 0,
      attendance: 90,
      enrollDate: '2026-08-01',
      program: {
        id: 'prog-bca',
        name: 'Bachelor of Computer Applications',
        code: 'BCA',
        department: { name: 'School of Computer Applications & IT (LJICA)', code: 'LJICA' },
        semesters: [
          {
            name: 'Semester 1',
            year: 1,
            subjects: [
              { code: 'BCA101', name: 'Programming in C', credits: 4 },
              { code: 'BCA102', name: 'Web Development Fundamentals', credits: 4 },
            ],
          },
        ],
        regulations: [],
      },
    })

    expect(res.subjects).toHaveLength(2)
    expect(res.subjects.every((s) => s.status === 'pending' && s.marksEntered === false && s.marksObtained === 0)).toBe(true)
    expect(res.regulationVerdict.outcome).toBe('pending')
    expect(res.academicSummary.maxTotalMarks).toBe(0)
  })

  it('uses real saved gradebook marks when entered', async () => {
    vi.mocked(getAllStoredMarksForStudent).mockReturnValue({
      BCA101: {
        studentId: 'stu-uuid-1',
        studentCode: '2026BCA010',
        studentName: 'Diya Shah',
        subjectCode: 'BCA101',
        subjectName: 'Programming in C',
        internalMarks: 26,
        midSemMarks: 17,
        endSemMarks: 42,
        totalMarks: 85,
        grade: 'A+',
        gradePoints: 9,
        status: 'passed',
        marksEntered: true,
        updatedAt: '2026-12-03T00:00:00Z',
        updatedBy: 'Prof. Test',
      },
    })

    const res = await computeStudentResult({
      id: 'stu-uuid-1',
      name: 'Diya Shah',
      studentId: '2026BCA010',
      email: 'diya.shah@ljku.edu.in',
      year: 1,
      status: 'active',
      gpa: 9,
      attendance: 90,
      enrollDate: '2026-08-01',
      program: {
        id: 'prog-bca',
        name: 'Bachelor of Computer Applications',
        code: 'BCA',
        department: { name: 'School of Computer Applications & IT (LJICA)', code: 'LJICA' },
        semesters: [
          {
            name: 'Semester 1',
            year: 1,
            subjects: [{ code: 'BCA101', name: 'Programming in C', credits: 4 }],
          },
        ],
        regulations: [],
      },
    })

    expect(res.subjects[0].marksObtained).toBe(85)
    expect(res.subjects[0].grade).toBe('A+')
    expect(res.subjects[0].status).toBe('passed')
    expect(res.academicSummary.percentage).toBe(85)
    expect(res.academicSummary.sgpa).toBe(9)
    expect(res.regulationVerdict.outcome).toBe('distinction')
  })
})
