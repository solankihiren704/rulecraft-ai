import ExcelJS from 'exceljs'
import { Readable } from 'node:stream'

/**
 * students.import.ts
 * Turns an uploaded .xlsx/.csv roster (and optional subject marks) into
 * structured objects the service can validate, and builds a department- and
 * program-aware LJ University Excel template in the other direction.
 */
export interface RawImportRow {
  row: number
  values: Record<string, string>
  subjectMarks?: Record<string, number>
}

export interface RawDetailedMarkRow {
  row: number
  studentId: string
  programCode?: string
  semesterName?: string
  subjectCode: string
  subjectName?: string
  internalMarks?: number
  midSemMarks?: number
  endSemMarks?: number
  totalMarks?: number
}

export interface ParsedImportWorkbook {
  rows: RawImportRow[]
  detailedMarks: RawDetailedMarkRow[]
}

const HEADER_ALIASES: Record<string, string> = {
  name: 'name',
  fullname: 'name',
  studentname: 'name',
  email: 'email',
  emailaddress: 'email',
  studentid: 'studentId',
  id: 'studentId',
  rollno: 'studentId',
  rollnumber: 'studentId',
  enrollmentno: 'studentId',
  program: 'programCode',
  programcode: 'programCode',
  code: 'programCode',
  programname: 'programName',
  branch: 'departmentName',
  department: 'departmentName',
  departmentname: 'departmentName',
  dept: 'departmentName',
  deptname: 'departmentName',
  departmentcode: 'departmentCode',
  deptcode: 'departmentCode',
  year: 'year',
  division: 'division',
  div: 'division',
  section: 'division',
  status: 'status',
  gpa: 'gpa',
  gpaoptional: 'gpa',
  cgpa: 'gpa',
  attendance: 'attendance',
  attendancepercent: 'attendance',
  attendancepercentage: 'attendance',
  att: 'attendance',
  presence: 'attendance',
}

const MARKS_HEADER_ALIASES: Record<string, string> = {
  studentid: 'studentId',
  rollno: 'studentId',
  rollnumber: 'studentId',
  enrollmentno: 'studentId',
  programcode: 'programCode',
  program: 'programCode',
  semester: 'semesterName',
  semestername: 'semesterName',
  subjectcode: 'subjectCode',
  coursecode: 'subjectCode',
  subjectname: 'subjectName',
  coursename: 'subjectName',
  internal: 'internalMarks',
  internal30: 'internalMarks',
  internalmarks: 'internalMarks',
  midsem: 'midSemMarks',
  midsem20: 'midSemMarks',
  midsemmarks: 'midSemMarks',
  endsem: 'endSemMarks',
  endsem50: 'endSemMarks',
  endsemmarks: 'endSemMarks',
  total: 'totalMarks',
  total100: 'totalMarks',
  totalmarks: 'totalMarks',
  marks: 'totalMarks',
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function extractCellString(cell: ExcelJS.Cell): string {
  const val = cell.value
  if (val === null || val === undefined) return ''
  if (typeof val === 'object') {
    if ('result' in val) {
      const res = (val as ExcelJS.CellFormulaValue).result
      if (res === null || res === undefined) return ''
      if (typeof res === 'object' && 'error' in res) return ''
      return String(res).trim()
    }
    if ('richText' in val) {
      return (val as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join('').trim()
    }
    if ('text' in val && typeof (val as ExcelJS.CellHyperlinkValue).text === 'string') {
      return (val as ExcelJS.CellHyperlinkValue).text.trim()
    }
    if (val instanceof Date) {
      return val.toISOString().slice(0, 10)
    }
  }
  return cell.text?.trim() ?? String(val).trim()
}

/**
 * Matches dynamic subject mark column headers such as:
 *   "BCA101 - Programming in C (/100)"
 *   "CS101 (/100)"
 *   "ME301: Thermodynamics"
 */
function parseSubjectHeaderCode(rawHeader: string): string | null {
  const trimmed = rawHeader.trim()
  if (!trimmed) return null
  const match = trimmed.match(/^([A-Za-z]{2,10}\d{2,4}[A-Za-z]?)\s*(?:[-–:|(]|$)/)
  if (match) return match[1].toUpperCase()
  const marksMatch = trimmed.match(/^([A-Za-z0-9_-]{3,14})\s*\(\s*\/\s*100\s*\)$/i)
  if (marksMatch) return marksMatch[1].toUpperCase()
  return null
}

function findHeaderRow(sheet: ExcelJS.Worksheet, requiredKeys: string[], aliases: Record<string, string>): number {
  const maxScan = Math.min(12, sheet.rowCount || 12)
  for (let r = 1; r <= maxScan; r++) {
    const row = sheet.getRow(r)
    const foundKeys = new Set<string>()
    row.eachCell({ includeEmpty: false }, (cell) => {
      const raw = extractCellString(cell)
      const mapped = aliases[normalizeHeader(raw)]
      if (mapped) foundKeys.add(mapped)
    })
    if (requiredKeys.every((k) => foundKeys.has(k))) {
      return r
    }
  }
  return 1
}

export async function parseImportWorkbook(buffer: Buffer, filename: string): Promise<ParsedImportWorkbook> {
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
    // exceljs resolves its Buffer parameter type against a nested @types/node
    // rather than this project's — type-only mismatch, same runtime Buffer.
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
  }

  const sheet = workbook.worksheets[0]
  if (!sheet) return { rows: [], detailedMarks: [] }

  const headerRowIdx = findHeaderRow(sheet, ['name', 'email'], HEADER_ALIASES)
  const columns: (string | undefined)[] = []
  const subjectColumns: (string | undefined)[] = []

  sheet.getRow(headerRowIdx).eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const raw = extractCellString(cell)
    if (!raw) return
    const alias = HEADER_ALIASES[normalizeHeader(raw)]
    if (alias) {
      columns[colNumber] = alias
    } else {
      const subCode = parseSubjectHeaderCode(raw)
      if (subCode) subjectColumns[colNumber] = subCode
    }
  })

  const rows: RawImportRow[] = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowIdx) return
    const values: Record<string, string> = {}
    const subjectMarks: Record<string, number> = {}

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const text = extractCellString(cell)
      if (!text) return

      const key = columns[colNumber]
      if (key) {
        values[key] = text
        return
      }

      const subCode = subjectColumns[colNumber]
      if (subCode) {
        const numeric = Number(text)
        if (!Number.isNaN(numeric) && Number.isFinite(numeric)) {
          subjectMarks[subCode] = Math.min(100, Math.max(0, Math.round(numeric)))
        }
      }
    })

    if (Object.keys(values).length === 0) return
    // Skip unused pre-formatted template rows (where no student identity was entered)
    if (!values.name && !values.email && !values.studentId) return
    // Automatically skip untouched template sample rows
    if (values.name?.trim().toUpperCase().startsWith('[SAMPLE]')) return

    rows.push({
      row: rowNumber,
      values,
      ...(Object.keys(subjectMarks).length > 0 ? { subjectMarks } : {}),
    })
  })

  // Optional Sheet 2: "Subject Marks (Detailed)"
  const detailedMarks: RawDetailedMarkRow[] = []
  const marksSheet =
    workbook.getWorksheet('Subject Marks (Detailed)') ??
    workbook.worksheets.find((ws) => ws.name.toLowerCase().includes('subject marks'))

  if (marksSheet && marksSheet.id !== sheet.id) {
    const marksHeaderIdx = findHeaderRow(marksSheet, ['studentId', 'subjectCode'], MARKS_HEADER_ALIASES)
    const marksCols: (string | undefined)[] = []
    marksSheet.getRow(marksHeaderIdx).eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const raw = extractCellString(cell)
      if (!raw) return
      marksCols[colNumber] = MARKS_HEADER_ALIASES[normalizeHeader(raw)]
    })

    marksSheet.eachRow((row, rowNumber) => {
      if (rowNumber <= marksHeaderIdx) return
      const raw: Record<string, string> = {}
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const key = marksCols[colNumber]
        if (!key) return
        const text = extractCellString(cell)
        if (text) raw[key] = text
      })

      if (!raw.studentId || !raw.subjectCode) return
      if (raw.studentId.trim().toUpperCase().startsWith('[SAMPLE]')) return

      const parseOptNum = (v?: string): number | undefined => {
        if (v === undefined || v === '') return undefined
        const n = Number(v)
        return Number.isNaN(n) || !Number.isFinite(n) ? undefined : n
      }

      const internalMarks = parseOptNum(raw.internalMarks)
      const midSemMarks = parseOptNum(raw.midSemMarks)
      const endSemMarks = parseOptNum(raw.endSemMarks)
      const totalMarks = parseOptNum(raw.totalMarks)

      if (
        internalMarks === undefined &&
        midSemMarks === undefined &&
        endSemMarks === undefined &&
        totalMarks === undefined
      ) {
        return
      }

      detailedMarks.push({
        row: rowNumber,
        studentId: raw.studentId.trim(),
        programCode: raw.programCode?.trim().toUpperCase(),
        semesterName: raw.semesterName?.trim(),
        subjectCode: raw.subjectCode.trim().toUpperCase(),
        subjectName: raw.subjectName?.trim(),
        internalMarks,
        midSemMarks,
        endSemMarks,
        totalMarks,
      })
    })
  }

  return { rows, detailedMarks }
}

export async function parseImportRows(buffer: Buffer, filename: string): Promise<RawImportRow[]> {
  const { rows } = await parseImportWorkbook(buffer, filename)
  return rows
}

export interface TemplateSubjectInfo {
  code: string
  name: string
  credits: number
  semesterName: string
  semesterYear: number
}

export interface ProgramReference {
  code: string
  name: string
  departmentName: string
  departmentCode?: string
  years?: number
  subjects?: TemplateSubjectInfo[]
}

export interface ImportTemplateOptions {
  programs: ProgramReference[]
  selectedDepartmentName?: string
  selectedProgram?: ProgramReference | null
  targetYear?: number
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
}

function columnLetter(colIndex: number): string {
  let n = colIndex
  let letters = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    letters = String.fromCharCode(65 + rem) + letters
    n = Math.floor((n - 1) / 26)
  }
  return letters
}

function getScopedSubjects(program: ProgramReference, targetYear?: number): TemplateSubjectInfo[] {
  const all = program.subjects ?? []
  const filtered = targetYear ? all.filter((s) => s.semesterYear === targetYear) : all
  const list = filtered.length > 0 ? filtered : all
  const seen = new Set<string>()
  return list.filter((s) => {
    const key = s.code.toUpperCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export async function buildImportTemplate(
  input: ProgramReference[] | ImportTemplateOptions,
): Promise<Buffer> {
  const opts: ImportTemplateOptions = Array.isArray(input)
    ? { programs: input }
    : input

  const { programs, selectedDepartmentName, selectedProgram, targetYear } = opts
  const focusedProgram = selectedProgram ?? (programs.length === 1 ? programs[0] : null)
  const scopedSubjects = focusedProgram ? getScopedSubjects(focusedProgram, targetYear).slice(0, 12) : []

  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'LJ University — Result Engine'
  workbook.created = new Date()

  // =========================================================================
  // SHEET 1: Students & Marks (Primary Roster + Subject Marks)
  // =========================================================================
  const sheet = workbook.addWorksheet('Students & Marks', {
    views: [{ state: 'frozen', ySplit: 4 }],
  })

  const baseColumns: Partial<ExcelJS.Column>[] = [
    { key: 'name', width: 26 },
    { key: 'email', width: 32 },
    { key: 'studentId', width: 18 },
    { key: 'programCode', width: 15 },
    { key: 'departmentName', width: 34 },
    { key: 'programName', width: 34 },
    { key: 'year', width: 10 },
    { key: 'status', width: 14 },
    { key: 'gpa', width: 14 },
    { key: 'attendance', width: 14 },
  ]

  const subjectColumns: Partial<ExcelJS.Column>[] = scopedSubjects.map((sub) => ({
    key: `sub_${sub.code}`,
    width: Math.min(30, Math.max(18, `${sub.code} - ${sub.name}`.length + 2)),
  }))

  sheet.columns = [...baseColumns, ...subjectColumns]
  const totalCols = sheet.columns.length
  const lastColLetter = columnLetter(totalCols)

  // Row 1: University Title Banner
  sheet.mergeCells(`A1:${lastColLetter}1`)
  const titleCell = sheet.getCell('A1')
  titleCell.value = 'LJ UNIVERSITY — STUDENT ROSTER & SUBJECT MARKS IMPORT TEMPLATE'
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(1).height = 30

  // Row 2: Active Department & Program Scope Metadata
  const deptLabel =
    focusedProgram?.departmentName ?? selectedDepartmentName ?? 'All Departments (Multi-Department)'
  const progLabel = focusedProgram ? `${focusedProgram.name} (${focusedProgram.code})` : `All Programs (${programs.length})`
  const yearLabel = targetYear ? `Year ${targetYear}` : 'All Years'
  const subjectLabel =
    scopedSubjects.length > 0
      ? `${scopedSubjects.length} Program Subjects Included`
      : 'Multi-program mode — use "Subject Marks (Detailed)" sheet for subject marks'

  sheet.mergeCells(`A2:${lastColLetter}2`)
  const metaCell = sheet.getCell('A2')
  metaCell.value = `Department: ${deptLabel}   |   Program: ${progLabel}   |   Year: ${yearLabel}   |   Subjects: ${subjectLabel}`
  metaCell.font = { bold: true, size: 10, color: { argb: 'FF312E81' } }
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } }
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(2).height = 22

  // Row 3: Quick Guidance Strip
  sheet.mergeCells(`A3:${lastColLetter}3`)
  const guideCell = sheet.getCell('A3')
  guideCell.value =
    'Instructions: Fields marked * are required. Enter 0–100 in subject columns (leave blank if entering marks later in Gradebook). Delete or overwrite Row 5 sample before upload.'
  guideCell.font = { italic: true, size: 9, color: { argb: 'FF475569' } }
  guideCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
  guideCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(3).height = 20

  // Row 4: Column Headers
  const baseHeaders = [
    'Name *',
    'Email *',
    'Student ID *',
    'Program Code *',
    'Department',
    'Program Name',
    'Year *',
    'Status',
    'GPA (Optional)',
    'Attendance %',
  ]
  const subjectHeaders = scopedSubjects.map((sub) => `${sub.code} - ${sub.name} (/100)`)
  const headerRow = sheet.getRow(4)
  headerRow.values = [...baseHeaders, ...subjectHeaders]
  headerRow.height = 30
  headerRow.eachCell((cell, colNumber) => {
    const isSubjectCol = colNumber > baseHeaders.length
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isSubjectCol ? 'FF065F46' : 'FF1E293B' },
    }
    cell.alignment = { vertical: 'middle', horizontal: isSubjectCol ? 'center' : 'left', wrapText: true }
    cell.border = THIN_BORDER
  })

  // Row 5: Realistic Sample Row tailored to selected Department & Program
  const sampleProg = focusedProgram ?? programs[0]
  const sampleDeptName = sampleProg?.departmentName ?? selectedDepartmentName ?? 'School of Computer Applications & IT (LJICA)'
  const sampleProgName = sampleProg?.name ?? 'Bachelor of Computer Applications'
  const sampleProgCode = sampleProg?.code ?? 'BCA'
  const sampleYear = targetYear ?? Math.min(2, sampleProg?.years ?? 2)

  const sampleRowValues: (string | number)[] = [
    '[SAMPLE] Aarav Patel',
    `aarav.patel.${sampleProgCode.toLowerCase()}@ljku.edu.in`,
    `2026${sampleProgCode}001`,
    sampleProgCode,
    sampleDeptName,
    sampleProgName,
    sampleYear,
    'active',
    8.4,
    88,
    ...scopedSubjects.map((_, idx) => Math.min(95, 76 + idx * 3)),
  ]
  const sampleRow = sheet.getRow(5)
  sampleRow.values = sampleRowValues
  sampleRow.height = 22
  sampleRow.eachCell((cell, colNumber) => {
    cell.font = { italic: true, size: 10, color: { argb: 'FF64748B' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } }
    cell.border = THIN_BORDER
    if (colNumber >= 7) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
    }
  })

  // Pre-format data entry rows 6..105 with clean borders, defaults & Excel validations
  const progCodesList = [...new Set(programs.map((p) => p.code))].slice(0, 25)
  const maxYears = focusedProgram?.years ?? 5

  for (let r = 6; r <= 105; r++) {
    const row = sheet.getRow(r)
    row.height = 20
    if (focusedProgram) {
      row.getCell(4).value = focusedProgram.code
      row.getCell(5).value = focusedProgram.departmentName
      row.getCell(6).value = focusedProgram.name
      if (targetYear) row.getCell(7).value = targetYear
      row.getCell(8).value = 'active'
    } else if (selectedDepartmentName) {
      row.getCell(5).value = selectedDepartmentName
    }
    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c)
      cell.border = THIN_BORDER
      cell.font = { size: 10, color: { argb: 'FF0F172A' } }
      if (c >= 7) cell.alignment = { vertical: 'middle', horizontal: 'center' }
    }
  }

  // Excel data validations on rows 5..105
  for (let r = 5; r <= 105; r++) {
    if (progCodesList.length > 0 && progCodesList.join(',').length < 240) {
      sheet.getCell(r, 4).dataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: [`"${progCodesList.join(',')}"`],
      }
    }
    sheet.getCell(r, 7).dataValidation = {
      type: 'whole',
      operator: 'between',
      allowBlank: false,
      formulae: [1, maxYears],
      errorTitle: 'Invalid Year',
      error: `Academic year must be between 1 and ${maxYears}.`,
    }
    sheet.getCell(r, 8).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"active,suspended,graduated"'],
    }
    sheet.getCell(r, 10).dataValidation = {
      type: 'decimal',
      operator: 'between',
      allowBlank: true,
      formulae: [0, 100],
      errorTitle: 'Invalid Attendance',
      error: 'Attendance percentage must be between 0 and 100.',
    }
    for (let c = baseHeaders.length + 1; c <= totalCols; c++) {
      sheet.getCell(r, c).dataValidation = {
        type: 'decimal',
        operator: 'between',
        allowBlank: true,
        formulae: [0, 100],
        errorTitle: 'Invalid Marks',
        error: 'Subject marks must be between 0 and 100.',
      }
    }
  }

  sheet.autoFilter = { from: 'A4', to: `${lastColLetter}4` }

  // =========================================================================
  // SHEET 2: Subject Marks (Detailed — Internal / Mid-Sem / End-Sem)
  // =========================================================================
  const marksSheet = workbook.addWorksheet('Subject Marks (Detailed)', {
    views: [{ state: 'frozen', ySplit: 3 }],
  })
  marksSheet.columns = [
    { key: 'studentId', width: 20 },
    { key: 'programCode', width: 15 },
    { key: 'semesterName', width: 16 },
    { key: 'subjectCode', width: 15 },
    { key: 'subjectName', width: 34 },
    { key: 'internalMarks', width: 15 },
    { key: 'midSemMarks', width: 15 },
    { key: 'endSemMarks', width: 15 },
    { key: 'totalMarks', width: 14 },
    { key: 'result', width: 18 },
  ]

  marksSheet.mergeCells('A1:J1')
  const mTitle = marksSheet.getCell('A1')
  mTitle.value = 'LJ UNIVERSITY — SUBJECT-WISE COMPONENT MARKS ENTRY (OPTIONAL)'
  mTitle.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
  mTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }
  mTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  marksSheet.getRow(1).height = 28

  marksSheet.mergeCells('A2:J2')
  const mSub = marksSheet.getCell('A2')
  mSub.value = `Scope: ${deptLabel} | ${progLabel}. Use this sheet when entering Internal (/30), Mid-Sem (/20), and End-Sem (/50) marks separately.`
  mSub.font = { italic: true, size: 9, color: { argb: 'FF064E3B' } }
  mSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } }
  mSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  marksSheet.getRow(2).height = 20

  const mHeaders = [
    'Student ID *',
    'Program Code *',
    'Semester',
    'Subject Code *',
    'Subject Name',
    'Internal (/30)',
    'Mid-Sem (/20)',
    'End-Sem (/50)',
    'Total (/100)',
    'Result Status',
  ]
  const mHeaderRow = marksSheet.getRow(3)
  mHeaderRow.values = mHeaders
  mHeaderRow.height = 26
  mHeaderRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    cell.border = THIN_BORDER
  })

  // Seed sample component rows using real subjects from the selected program(s)
  const detailedSubjectSamples: { progCode: string; sub: TemplateSubjectInfo }[] = []
  if (focusedProgram) {
    getScopedSubjects(focusedProgram, targetYear).forEach((sub) =>
      detailedSubjectSamples.push({ progCode: focusedProgram.code, sub }),
    )
  } else {
    for (const p of programs.slice(0, 4)) {
      getScopedSubjects(p, targetYear)
        .slice(0, 2)
        .forEach((sub) => detailedSubjectSamples.push({ progCode: p.code, sub }))
    }
  }

  let mRowIdx = 4
  for (const item of detailedSubjectSamples.slice(0, 12)) {
    const r = marksSheet.getRow(mRowIdx)
    r.getCell(1).value = `[SAMPLE] 2026${item.progCode}001`
    r.getCell(2).value = item.progCode
    r.getCell(3).value = item.sub.semesterName
    r.getCell(4).value = item.sub.code
    r.getCell(5).value = item.sub.name
    r.getCell(6).value = 24
    r.getCell(7).value = 16
    r.getCell(8).value = 39
    r.getCell(9).value = { formula: `IF(AND(F${mRowIdx}="",G${mRowIdx}="",H${mRowIdx}=""),"",SUM(F${mRowIdx}:H${mRowIdx}))`, result: 79 }
    r.getCell(10).value = { formula: `IF(I${mRowIdx}="","",IF(I${mRowIdx}>=40,"PASS",IF(I${mRowIdx}>=35,"GRACE ELIGIBLE","FAIL")))`, result: 'PASS' }
    r.eachCell((cell, col) => {
      cell.font = { italic: true, size: 10, color: { argb: 'FF64748B' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } }
      cell.border = THIN_BORDER
      if (col >= 6) cell.alignment = { vertical: 'middle', horizontal: 'center' }
    })
    mRowIdx++
  }

  // Add formula + validation rows below sample rows
  for (let r = mRowIdx; r <= mRowIdx + 100; r++) {
    const row = marksSheet.getRow(r)
    row.getCell(9).value = { formula: `IF(AND(F${r}="",G${r}="",H${r}=""),"",SUM(F${r}:H${r}))` }
    row.getCell(10).value = { formula: `IF(I${r}="","",IF(I${r}>=40,"PASS",IF(I${r}>=35,"GRACE ELIGIBLE","FAIL")))` }
    for (let c = 1; c <= 10; c++) {
      const cell = row.getCell(c)
      cell.border = THIN_BORDER
      if (c >= 6) cell.alignment = { vertical: 'middle', horizontal: 'center' }
    }
    row.getCell(6).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 30] }
    row.getCell(7).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 20] }
    row.getCell(8).dataValidation = { type: 'whole', operator: 'between', allowBlank: true, formulae: [0, 50] }
  }

  // =========================================================================
  // SHEET 3: Catalog Reference (Department -> Program -> Semester -> Subject)
  // =========================================================================
  const ref = workbook.addWorksheet('Catalog Reference', {
    views: [{ state: 'frozen', ySplit: 2 }],
  })
  ref.columns = [
    { key: 'departmentCode', width: 16 },
    { key: 'departmentName', width: 36 },
    { key: 'programCode', width: 15 },
    { key: 'programName', width: 34 },
    { key: 'years', width: 10 },
    { key: 'semesterName', width: 16 },
    { key: 'semesterYear', width: 10 },
    { key: 'subjectCode', width: 15 },
    { key: 'subjectName', width: 38 },
    { key: 'credits', width: 10 },
  ]
  ref.mergeCells('A1:J1')
  const refTitle = ref.getCell('A1')
  refTitle.value = 'LJ UNIVERSITY — OFFICIAL DEPARTMENT, PROGRAM & SUBJECT CATALOG REFERENCE'
  refTitle.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } }
  refTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
  refTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  ref.getRow(1).height = 24

  const refHeader = ref.getRow(2)
  refHeader.values = [
    'Dept Code',
    'Department Name',
    'Program Code',
    'Program Name',
    'Duration',
    'Semester',
    'Year',
    'Subject Code',
    'Subject Name',
    'Credits',
  ]
  refHeader.height = 22
  refHeader.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
    cell.border = THIN_BORDER
  })

  let refRowCount = 0
  for (const p of programs) {
    const subs = getScopedSubjects(p, targetYear)
    if (subs.length === 0) {
      const r = ref.addRow({
        departmentCode: p.departmentCode ?? '—',
        departmentName: p.departmentName,
        programCode: p.code,
        programName: p.name,
        years: p.years ? `${p.years} Yrs` : '—',
        semesterName: '—',
        semesterYear: '—',
        subjectCode: '—',
        subjectName: 'No subjects configured yet in Academic Structure',
        credits: '—',
      })
      r.eachCell((cell) => {
        cell.border = THIN_BORDER
      })
      refRowCount++
      continue
    }
    for (const s of subs) {
      const r = ref.addRow({
        departmentCode: p.departmentCode ?? '—',
        departmentName: p.departmentName,
        programCode: p.code,
        programName: p.name,
        years: p.years ? `${p.years} Yrs` : '—',
        semesterName: s.semesterName,
        semesterYear: s.semesterYear,
        subjectCode: s.code,
        subjectName: s.name,
        credits: s.credits,
      })
      const isAlt = refRowCount % 2 === 1
      r.eachCell((cell) => {
        cell.border = THIN_BORDER
        if (isAlt) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
        }
      })
      refRowCount++
    }
  }
  if (programs.length === 0) {
    ref.addRow({ departmentCode: '—', departmentName: 'No programs match this filter' })
  }

  // =========================================================================
  // SHEET 4: Instructions
  // =========================================================================
  const guide = workbook.addWorksheet('Instructions')
  guide.columns = [{ width: 28 }, { width: 88 }]
  guide.mergeCells('A1:B1')
  const gTitle = guide.getCell('A1')
  gTitle.value = 'HOW TO USE THIS LJ UNIVERSITY IMPORT TEMPLATE'
  gTitle.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
  gTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } }
  guide.getRow(1).height = 26

  const instructions: [string, string][] = [
    ['1. Student Roster', 'Fill student records on Sheet 1 ("Students & Marks") starting from Row 5 (replace or delete the [SAMPLE] row).'],
    ['2. Subject Marks (Quick)', 'If a single Program is selected, its subjects appear as green columns on Sheet 1. Enter marks out of 100, or leave blank if you will enter marks later in Gradebook.'],
    ['3. Subject Marks (Detailed)', 'To enter Internal (/30), Mid-Sem (/20), and End-Sem (/50) separately, use Sheet 2 ("Subject Marks (Detailed)") matching Student ID and Subject Code.'],
    ['4. Auto GPA Calculation', 'If GPA is left blank and subject marks are provided, the Result Engine automatically calculates the student\'s real SGPA/CGPA from the entered marks.'],
    ['5. Catalog Reference', 'Check Sheet 3 ("Catalog Reference") for valid Program Codes, Departments, Semesters, and Subject Codes configured in Academic Structure.'],
    ['6. Default Portal Login', 'Each imported student receives a portal login account using their Email / Roll No and default password Demo@1234.'],
  ]
  instructions.forEach(([step, detail]) => {
    const r = guide.addRow([step, detail])
    r.height = 24
    r.getCell(1).font = { bold: true, color: { argb: 'FF0F172A' } }
    r.getCell(2).alignment = { wrapText: true, vertical: 'middle' }
    r.eachCell((c) => {
      c.border = THIN_BORDER
    })
  })

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}

export interface StudentCredentialRow {
  studentId: string
  name: string
  email: string
  departmentName?: string
  programName?: string
  year: number
  tempPassword?: string
}

export async function buildCredentialsWorkbook(
  students: StudentCredentialRow[],
  portalUrl = 'http://localhost:5173',
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'LJ University — Result Engine'
  workbook.created = new Date()

  const sheet = workbook.addWorksheet('Student Login Credentials')
  sheet.columns = [
    { header: 'Student ID / Roll No', key: 'studentId', width: 22 },
    { header: 'Full Name', key: 'name', width: 26 },
    { header: 'Department', key: 'departmentName', width: 26 },
    { header: 'Program', key: 'programName', width: 28 },
    { header: 'Year', key: 'year', width: 10 },
    { header: 'Login Email', key: 'email', width: 30 },
    { header: 'Default Password', key: 'password', width: 18 },
    { header: 'Portal Login URL', key: 'portalUrl', width: 28 },
    { header: 'Login Note', key: 'note', width: 40 },
  ]

  const headerRow = sheet.getRow(1)
  headerRow.height = 24
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
  })

  students.forEach((s) => {
    sheet.addRow({
      studentId: s.studentId,
      name: s.name,
      departmentName: s.departmentName || '—',
      programName: s.programName || '—',
      year: s.year,
      email: s.email,
      password: s.tempPassword || 'Demo@1234',
      portalUrl,
      note: 'Log in with Roll No or Email; change pass on 1st login.',
    })
  })

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
