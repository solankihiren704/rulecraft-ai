import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { evaluateRegulation } from '@/rule-engine/evaluate'
import type { ConditionNode } from '@/types'
import { getWorkflowStatus, type ResultWorkflowStatus } from '@/modules/results/results.workflow'
import { getAllStoredMarksForStudent, type GradebookEntry } from '@/modules/results/gradebook.store'
import { roundFixed, calculateSgpa, calculatePercentage } from '@/utils/math'
import { computeRuleSetFingerprint } from '@/utils/crypto'

export interface SubjectResult {
  code: string
  name: string
  credits: number
  maxMarks: number
  marksObtained: number
  internalMarks?: number
  midSemMarks?: number
  endSemMarks?: number
  grade: string
  gradePoints: number
  status: 'passed' | 'passed_with_grace' | 'failed' | 'pending'
  marksEntered?: boolean
  graceMarksApplied?: number
}

export interface VerificationData {
  token: string
  verificationUrl: string
  qrCodeDataUrl: string
  issuedAt: string
  issuer: string
  certificateNo: string
}

export interface StudentResultData {
  student: {
    id: string
    name: string
    studentId: string
    email: string
    programName: string
    programCode: string
    departmentName: string
    year: number
    semesterName: string
    status: string
    enrollDate: string
    attendance?: number
  }
  academicSummary: {
    totalMarksObtained: number
    maxTotalMarks: number
    percentage: number
    sgpa: number
    cgpa: number
    totalCredits: number
    creditsEarned: number
  }
  subjects: SubjectResult[]
  regulationVerdict: {
    regulationName: string
    regulationCode: string
    ruleFingerprint?: string
    outcome: 'promoted' | 'promoted_with_atkt' | 'distinction' | 'detained' | 'pending'
    outcomeLabel: string
    ruleEvaluations: {
      ruleName: string
      ruleType: string
      passed: boolean
      detail: string
    }[]
  }
  verification: VerificationData
  publicationStatus: ResultWorkflowStatus
  generatedAt: string
}

const VERIFY_SECRET = process.env.JWT_SECRET || 'rulecraft-verification-secret-2026'

export function generateVerificationToken(studentId: string): string {
  const sig = crypto.createHmac('sha256', VERIFY_SECRET).update(studentId).digest('hex').slice(0, 16)
  return Buffer.from(`${studentId}::${sig}`).toString('base64url')
}

export function validateVerificationToken(token: string): string | null {
  try {
    const raw = Buffer.from(token, 'base64url').toString('utf8')
    const [studentId, sig] = raw.split('::')
    if (!studentId || !sig) return null
    const expected = crypto.createHmac('sha256', VERIFY_SECRET).update(studentId).digest('hex').slice(0, 16)
    if (sig === expected) return studentId
    return null
  } catch {
    return null
  }
}

export interface ComputeStudentResultOptions {
  skipQrAndWorkflow?: boolean
  preloadedMarks?: Record<string, GradebookEntry>
  cachedFingerprint?: string
  defaultWorkflowStatus?: ResultWorkflowStatus
}

export async function computeStudentResult(
  student: {
    id: string
    name: string
    studentId: string
    email: string
    year: number
    status: string
    gpa: number
    attendance?: number | null
    enrollDate: Date | string
    program: {
      id: string
      name: string
      code: string
      department: { name: string; code: string }
      semesters: {
        name: string
        year: number
        subjects: { code: string; name: string; credits: number }[]
      }[]
      regulations: {
        id: string
        name: string
        code: string
        rules: { name: string; type: string; outcome: string; active: boolean; conditionTree: unknown }[]
      }[]
    }
  },
  options?: ComputeStudentResultOptions,
): Promise<StudentResultData> {
  const semesterNum = Math.min(8, Math.max(1, student.year * 2))
  const yearSemesters = student.program.semesters.filter((s) => s.year === student.year && s.subjects.length > 0)
  const effectiveSemesters =
    yearSemesters.length > 0
      ? yearSemesters
      : student.program.semesters.filter((s) => s.subjects.length > 0)

  const semesterName = effectiveSemesters[effectiveSemesters.length - 1]?.name ?? `Semester ${semesterNum}`

  // Use the real curriculum subjects configured for this student's program/year in PostgreSQL.
  const dbSubjects = effectiveSemesters
    .flatMap((s) => s.subjects)
    .filter((s, idx, arr) => arr.findIndex((x) => x.code.toUpperCase() === s.code.toUpperCase()) === idx)

  const gpaNorm = student.gpa <= 4.0 ? (student.gpa / 4.0) * 10.0 : student.gpa
  const storedMarks = options?.preloadedMarks ?? getAllStoredMarksForStudent(student.id, student.studentId)

  // If the program has no subjects configured yet in DB, still surface any imported/saved marks.
  const rawSubjects =
    dbSubjects.length > 0
      ? dbSubjects
      : Object.values(storedMarks).map((m) => ({
          code: m.subjectCode,
          name: m.subjectName || m.subjectCode,
          credits: 4,
        }))

  const subjects: SubjectResult[] = rawSubjects.map((sub) => {
    const saved = storedMarks[sub.code.toUpperCase()]
    if (saved) {
      return {
        code: sub.code,
        name: sub.name,
        credits: sub.credits,
        maxMarks: 100,
        marksObtained: saved.totalMarks,
        internalMarks: saved.internalMarks,
        midSemMarks: saved.midSemMarks,
        endSemMarks: saved.endSemMarks,
        grade: saved.grade,
        gradePoints: saved.gradePoints,
        status: saved.status,
        marksEntered: true,
        graceMarksApplied: saved.graceMarksApplied,
      }
    }

    // Real-life mode: never fabricate fake marks when faculty hasn't entered marks yet.
    return {
      code: sub.code,
      name: sub.name,
      credits: sub.credits,
      maxMarks: 100,
      marksObtained: 0,
      grade: '—',
      gradePoints: 0,
      status: 'pending',
      marksEntered: false,
    }
  })

  const evaluatedSubjects = subjects.filter((s) => s.marksEntered !== false && s.status !== 'pending')
  const totalMarksObtained = evaluatedSubjects.reduce((sum, s) => sum + s.marksObtained, 0)
  const maxTotalMarks = evaluatedSubjects.length * 100
  const percentage = maxTotalMarks > 0 ? calculatePercentage(totalMarksObtained, maxTotalMarks) : 0

  const totalCredits = subjects.reduce((sum, s) => sum + s.credits, 0)
  const creditsEarned = evaluatedSubjects
    .filter((s) => s.status !== 'failed')
    .reduce((sum, s) => sum + s.credits, 0)

  const sgpa = evaluatedSubjects.length > 0 ? calculateSgpa(evaluatedSubjects) : 0
  const cgpa = evaluatedSubjects.length > 0 ? sgpa : student.gpa > 0 ? roundFixed(gpaNorm, 2) : 0

  // Evaluate against active regulations
  const activeReg = student.program.regulations[0] ?? {
    name: 'Academic Regulations & Promotion Policy',
    code: 'REG-2024-STANDARD',
    rules: [],
  }

  const ruleFingerprint = options?.cachedFingerprint ?? computeRuleSetFingerprint(activeReg.rules)
  const failedCount = subjects.filter((s) => s.status === 'failed').length
  const attendanceVal = student.attendance != null ? Math.round(student.attendance) : (student.status === 'suspended' ? 64 : 88)
  const attendance = String(attendanceVal)

  const engineRules = activeReg.rules.map((r) => ({
    name: r.name,
    outcome: r.outcome,
    conditionTree: r.conditionTree as ConditionNode,
  }))

  const evaluationFacts = {
    cgpa: String(cgpa),
    gpa: String(student.gpa),
    subjectMarks: String(Math.round(percentage)),
    marks: String(Math.round(percentage)),
    attendancePercent: attendance,
    activeBacklogs: String(failedCount),
    credits: String(creditsEarned),
  }

  const evalResult = evaluateRegulation(engineRules, evaluationFacts)

  let outcome: 'promoted' | 'promoted_with_atkt' | 'distinction' | 'detained' | 'pending' = 'promoted'
  let outcomeLabel = 'PROMOTED TO NEXT ACADEMIC YEAR'

  if (subjects.length === 0) {
    outcome = 'pending'
    outcomeLabel = 'NO SUBJECTS CONFIGURED FOR THIS PROGRAM IN ACADEMIC STRUCTURE'
  } else if (evaluatedSubjects.length === 0) {
    outcome = 'pending'
    outcomeLabel = 'MARKS PENDING ENTRY — AWAITING GRADEBOOK EVALUATION'
  } else if (student.status === 'suspended' || failedCount > 2) {
    outcome = 'detained'
    outcomeLabel = 'DETAINED / ACADEMIC PROBATION'
  } else if (attendanceVal < 65) {
    outcome = 'detained'
    outcomeLabel = `DETAINED DUE TO ATTENDANCE SHORTAGE (${attendanceVal}% < 65%)`
  } else if (failedCount > 0) {
    outcome = 'promoted_with_atkt'
    outcomeLabel = 'PROMOTED WITH ATKT (ACTIVE BACKLOG)'
  } else if (cgpa >= 8.5) {
    outcome = 'distinction'
    outcomeLabel = 'PASSED WITH FIRST CLASS WITH DISTINCTION'
  }

  const enrollDateStr =
    student.enrollDate instanceof Date
      ? student.enrollDate.toISOString().slice(0, 10)
      : String(student.enrollDate).slice(0, 10)

  const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173'
  const verificationToken = generateVerificationToken(student.id)
  const verificationUrl = `${baseUrl}/verify/${verificationToken}`
  const qrCodeDataUrl = options?.skipQrAndWorkflow
    ? ''
    : await QRCode.toDataURL(verificationUrl, { width: 140, margin: 1 })
  const certYear = student.enrollDate instanceof Date ? student.enrollDate.getFullYear() : 2024
  const certificateNo = `NU-MRK-${student.studentId}-${certYear}`
  const publicationStatus = options?.skipQrAndWorkflow
    ? (options.defaultWorkflowStatus ?? 'published')
    : getWorkflowStatus(student.program.id || 'all').status

  return {
    student: {
      id: student.id,
      name: student.name,
      studentId: student.studentId,
      email: student.email,
      programName: student.program.name,
      programCode: student.program.code,
      departmentName: student.program.department.name,
      year: student.year,
      semesterName,
      status: student.status,
      enrollDate: enrollDateStr,
      attendance: attendanceVal,
    },
    academicSummary: {
      totalMarksObtained,
      maxTotalMarks,
      percentage,
      sgpa,
      cgpa,
      totalCredits,
      creditsEarned,
    },
    subjects,
    regulationVerdict: {
      regulationName: activeReg.name,
      regulationCode: activeReg.code,
      ruleFingerprint,
      outcome,
      outcomeLabel,
      ruleEvaluations: evalResult.breakdown.map((b) => ({
        ruleName: b.rule,
        ruleType: activeReg.rules.find((r) => r.name === b.rule)?.type ?? 'general',
        passed: b.passed,
        detail: b.detail,
      })),
    },
    verification: {
      token: verificationToken,
      verificationUrl,
      qrCodeDataUrl,
      issuedAt: new Date().toISOString(),
      issuer: 'Office of Controller of Examinations, LJ University',
      certificateNo,
    },
    publicationStatus,
    generatedAt: new Date().toISOString(),
  }
}

function findLogoPath(): string | undefined {
  const candidatePaths = [
    path.resolve(__dirname, '../../../assets/lj-logo.png'),
    path.resolve(process.cwd(), 'assets/lj-logo.png'),
    path.resolve(process.cwd(), 'backend/assets/lj-logo.png'),
    path.resolve(process.cwd(), 'frontend/public/lj-logo.png'),
  ]
  return candidatePaths.find((p) => fs.existsSync(p))
}

function drawMarksheetToDoc(doc: PDFKit.PDFDocument, data: StudentResultData, qrBuffer: Buffer, foundLogo?: string) {
  // University Header & Official Logo
  if (foundLogo) {
    try {
      const logoY = doc.y
      doc.image(foundLogo, (doc.page.width - 150) / 2, logoY, { fit: [150, 42], align: 'center' })
      doc.y = logoY + 48
    } catch {
      // Fallback gracefully
    }
  }

  doc.fontSize(18).font('Helvetica-Bold').fillColor('#0f172a').text('LJ UNIVERSITY', { align: 'center' })
  doc.fontSize(9.5).font('Helvetica').fillColor('#475569').text('ACADEMIC EVALUATION & EXAMINATION CONTROLLER', { align: 'center' })
  doc.moveDown(0.2)
  doc.fontSize(11.5).font('Helvetica-Bold').fillColor('#4338ca').text('OFFICIAL SEMESTER GRADE REPORT & MARKSHEET', { align: 'center' })
  doc.moveDown(0.5)

  // Horizontal Rule
  const leftMargin = 36
  const rightMargin = doc.page.width - 36
  doc.strokeColor('#cbd5e1').lineWidth(1).moveTo(leftMargin, doc.y).lineTo(rightMargin, doc.y).stroke()
  doc.moveDown(0.6)

  // Student Information Grid (explicit column widths prevent text collision)
  const col2X = leftMargin + 275
  const leftValW = 185
  const rightValW = rightMargin - (col2X + 82)

  const infoY = doc.y
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Student Name:', leftMargin, infoY)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(data.student.name, leftMargin + 78, infoY, { width: leftValW, ellipsis: true })
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Student ID:', col2X, infoY)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(data.student.studentId, col2X + 82, infoY, { width: rightValW, ellipsis: true })

  const line2Y = infoY + 15
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Program:', leftMargin, line2Y)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(`${data.student.programName} (${data.student.programCode})`, leftMargin + 78, line2Y, { width: leftValW, ellipsis: true })
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Semester / Year:', col2X, line2Y)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(`${data.student.semesterName} (Year ${data.student.year})`, col2X + 82, line2Y, { width: rightValW, ellipsis: true })

  const line3Y = line2Y + 15
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Department:', leftMargin, line3Y)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(data.student.departmentName, leftMargin + 78, line3Y, { width: leftValW, ellipsis: true })
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Academic Status:', col2X, line3Y)
  doc.font('Helvetica-Bold').fontSize(9).fillColor(data.student.status === 'active' ? '#16a34a' : '#dc2626').text(data.student.status.toUpperCase(), col2X + 82, line3Y, { width: rightValW, ellipsis: true })

  doc.y = line3Y + 18
  doc.strokeColor('#e2e8f0').lineWidth(0.5).moveTo(leftMargin, doc.y).lineTo(rightMargin, doc.y).stroke()
  doc.moveDown(0.6)

  // Table Header
  const cols = [
    { title: 'Code', x: leftMargin, w: 55 },
    { title: 'Subject Title', x: leftMargin + 60, w: 200 },
    { title: 'Credits', x: leftMargin + 265, w: 45 },
    { title: 'Max', x: leftMargin + 315, w: 35 },
    { title: 'Marks', x: leftMargin + 355, w: 40 },
    { title: 'Grade', x: leftMargin + 400, w: 40 },
    { title: 'Points', x: leftMargin + 445, w: 35 },
    { title: 'Status', x: leftMargin + 485, w: 45 },
  ]

  const tableHeaderY = doc.y
  doc.rect(leftMargin, tableHeaderY - 2, rightMargin - leftMargin, 16).fill('#f1f5f9')
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155')
  cols.forEach((c) => doc.text(c.title, c.x, tableHeaderY + 2, { width: c.w }))

  let curY = tableHeaderY + 18

  // Table Rows
  data.subjects.forEach((sub, idx) => {
    if (curY > doc.page.height - 210) {
      doc.addPage()
      curY = 48
    }

    if (idx % 2 === 1) {
      doc.rect(leftMargin, curY - 2, rightMargin - leftMargin, 16).fill('#f8fafc')
    }

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(sub.code, cols[0].x, curY, { width: cols[0].w })
    doc.font('Helvetica').fontSize(8).fillColor('#1e293b').text(sub.name, cols[1].x, curY, { width: cols[1].w, ellipsis: true })
    doc.text(String(sub.credits), cols[2].x, curY, { width: cols[2].w })
    doc.text(String(sub.maxMarks), cols[3].x, curY, { width: cols[3].w })

    const markStr =
      sub.status === 'pending' || sub.marksEntered === false
        ? '—'
        : sub.graceMarksApplied
          ? `${sub.marksObtained}*`
          : String(sub.marksObtained)
    doc.font('Helvetica-Bold').text(markStr, cols[4].x, curY, { width: cols[4].w })
    doc.fillColor(sub.status === 'pending' ? '#64748b' : '#4338ca').text(sub.grade, cols[5].x, curY, { width: cols[5].w })
    doc.fillColor('#0f172a').text(sub.status === 'pending' ? '—' : String(sub.gradePoints), cols[6].x, curY, { width: cols[6].w })

    const statusColor =
      sub.status === 'pending'
        ? '#64748b'
        : sub.status === 'failed'
          ? '#dc2626'
          : sub.status === 'passed_with_grace'
            ? '#d97706'
            : '#16a34a'
    const statusLabel =
      sub.status === 'pending'
        ? 'Pending'
        : sub.status === 'passed_with_grace'
          ? 'Pass*'
          : sub.status === 'failed'
            ? 'Fail'
            : 'Pass'
    doc.font('Helvetica-Bold').fillColor(statusColor).text(statusLabel, cols[7].x, curY, { width: cols[7].w })

    curY += 16
  })

  if (curY > doc.page.height - 210) {
    doc.addPage()
    curY = 48
  }

  doc.y = curY
  doc.moveDown(0.6)
  doc.strokeColor('#cbd5e1').lineWidth(1).moveTo(leftMargin, doc.y).lineTo(rightMargin, doc.y).stroke()
  doc.moveDown(0.6)

  // Summary Box
  const sumBoxY = doc.y
  doc.rect(leftMargin, sumBoxY, rightMargin - leftMargin, 42).fill('#f8fafc')
  doc.rect(leftMargin, sumBoxY, rightMargin - leftMargin, 42).strokeColor('#e2e8f0').lineWidth(0.5).stroke()

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('TOTAL MARKS', leftMargin + 15, sumBoxY + 8)
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text(`${data.academicSummary.totalMarksObtained} / ${data.academicSummary.maxTotalMarks}`, leftMargin + 15, sumBoxY + 20)

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('PERCENTAGE', leftMargin + 120, sumBoxY + 8)
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text(`${data.academicSummary.percentage}%`, leftMargin + 120, sumBoxY + 20)

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('SEMESTER SGPA', leftMargin + 220, sumBoxY + 8)
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#4338ca').text(data.academicSummary.sgpa.toFixed(2), leftMargin + 220, sumBoxY + 20)

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('CUMULATIVE CGPA', leftMargin + 325, sumBoxY + 8)
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#4338ca').text(data.academicSummary.cgpa.toFixed(2), leftMargin + 325, sumBoxY + 20)

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('CREDITS EARNED', leftMargin + 435, sumBoxY + 8)
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#16a34a').text(`${data.academicSummary.creditsEarned} / ${data.academicSummary.totalCredits}`, leftMargin + 435, sumBoxY + 20)

  doc.y = sumBoxY + 50
  doc.moveDown(0.5)

  // Regulation Decision Box
  const decisionY = doc.y
  const isPending = data.regulationVerdict.outcome === 'pending'
  const isPass = data.regulationVerdict.outcome !== 'detained' && !isPending
  const boxBg = isPending ? '#fffbeb' : isPass ? '#f0fdf4' : '#fef2f2'
  const boxBorder = isPending ? '#fde68a' : isPass ? '#bbf7d0' : '#fecaca'

  doc.rect(leftMargin, decisionY, rightMargin - leftMargin, 55).fill(boxBg)
  doc.rect(leftMargin, decisionY, rightMargin - leftMargin, 55).strokeColor(boxBorder).lineWidth(1).stroke()

  doc.font('Helvetica-Bold').fontSize(8).fillColor(isPending ? '#92400e' : isPass ? '#166534' : '#991b1b')
  doc.text(`LJ RESULT ENGINE REGULATION DECISION (${data.regulationVerdict.regulationCode})`, leftMargin + 12, decisionY + 8)

  doc.font('Helvetica-Bold').fontSize(11).fillColor(isPending ? '#b45309' : isPass ? '#15803d' : '#b91c1c')
  doc.text(data.regulationVerdict.outcomeLabel, leftMargin + 12, decisionY + 20, { width: rightMargin - leftMargin - 24, ellipsis: true })

  doc.font('Helvetica').fontSize(8).fillColor('#475569')
  const ruleSummary = data.regulationVerdict.ruleEvaluations
    .map((r) => `${r.ruleName}: ${r.passed ? 'Satisfied' : 'Not Satisfied'}`)
    .join('  |  ')
  doc.text(`Policy: ${data.regulationVerdict.regulationName}  •  ${ruleSummary}`, leftMargin + 12, decisionY + 36, { width: rightMargin - leftMargin - 24, ellipsis: true })

  // Footer, Verification QR & Signatures (fixed cleanly near bottom of page)
  const footY = doc.page.height - 78
  doc.strokeColor('#e2e8f0').lineWidth(0.5).moveTo(leftMargin, footY - 10).lineTo(rightMargin, footY - 10).stroke()
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#4338ca').text('OFFICIALLY VERIFIED ACADEMIC RECORD', leftMargin, footY)
  doc.font('Helvetica').fontSize(7).fillColor('#64748b')
  doc.text(`Certificate No: ${data.verification.certificateNo}`, leftMargin, footY + 11)
  doc.text(`Issued On: ${new Date(data.generatedAt).toLocaleDateString()}  •  Office: ${data.verification.issuer}`, leftMargin, footY + 21, { width: 270, ellipsis: true })
  doc.text('Scan QR code with any camera to verify authenticity online.', leftMargin, footY + 31)

  const qrX = rightMargin - 195
  doc.image(qrBuffer, qrX, footY - 4, { width: 44 })
  doc.font('Helvetica-Bold').fontSize(6).fillColor('#475569').text('SCAN TO VERIFY', qrX - 4, footY + 42, { width: 52, align: 'center' })

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text('CONTROLLER OF EXAMINATIONS', rightMargin - 135, footY + 12, { width: 135, align: 'right' })
  doc.font('Helvetica').fontSize(7).fillColor('#64748b').text('LJ University', rightMargin - 135, footY + 23, { width: 135, align: 'right' })
}

export async function renderMarksheetPdf(data: StudentResultData): Promise<Buffer> {
  return renderBatchMarksheetsPdf([data])
}

export async function renderBatchMarksheetsPdf(items: StudentResultData[]): Promise<Buffer> {
  const qrBuffers = await Promise.all(
    items.map((item) => QRCode.toBuffer(item.verification.verificationUrl, { width: 64, margin: 1 })),
  )
  const foundLogo = findLogoPath()

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4' })
    const chunks: Buffer[] = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    items.forEach((data, idx) => {
      if (idx > 0) doc.addPage()
      drawMarksheetToDoc(doc, data, qrBuffers[idx], foundLogo)
    })

    doc.end()
  })
}
