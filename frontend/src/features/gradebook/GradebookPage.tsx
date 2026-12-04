import { useEffect, useState, useMemo, useRef } from 'react'
import {
  TableProperties,
  Save,
  Send,
  Sparkles,
  Search,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Sliders,
  Loader2,
  BookOpen,
  ShieldCheck,
  RefreshCw,
  FileSpreadsheet,
  Upload,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import Modal from '@/components/ui/Modal'
import {
  downloadGradebookTemplate,
  getGradebookMatrix,
  importGradebookMarks,
  saveGradebookMatrix,
  type GradebookMatrixResponse,
  type GradebookStudentRow,
} from '@/api/gradebook'
import { triggerBlobDownload } from '@/utils/download'
import { ApiRequestError } from '@/api/client'

const gradeBadgeColors: Record<string, string> = {
  O: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'A+': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  A: 'bg-purple-50 text-purple-700 border-purple-200',
  'B+': 'bg-sky-50 text-sky-700 border-sky-200',
  B: 'bg-teal-50 text-teal-700 border-teal-200',
  C: 'bg-amber-50 text-amber-700 border-amber-200',
  F: 'bg-rose-50 text-rose-700 border-rose-200',
}

function calculateGrade(total: number) {
  if (total >= 90) return { grade: 'O', gradePoints: 10 }
  if (total >= 80) return { grade: 'A+', gradePoints: 9 }
  if (total >= 70) return { grade: 'A', gradePoints: 8 }
  if (total >= 60) return { grade: 'B+', gradePoints: 7 }
  if (total >= 50) return { grade: 'B', gradePoints: 6 }
  if (total >= 40) return { grade: 'C', gradePoints: 5 }
  return { grade: 'F', gradePoints: 0 }
}

export default function GradebookPage() {
  const { showToast } = useToast()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [downloadingSheet, setDownloadingSheet] = useState(false)
  const [importingSheet, setImportingSheet] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [data, setData] = useState<GradebookMatrixResponse | null>(null)
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('')
  const [selectedProgramId, setSelectedProgramId] = useState('')
  const [selectedSemesterId, setSelectedSemesterId] = useState('')
  const [selectedSubjectCode, setSelectedSubjectCode] = useState('')
  const [selectedDivision, setSelectedDivision] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'passed' | 'grace' | 'failed' | 'pending'>('all')

  // Editable rows state
  const [rows, setRows] = useState<GradebookStudentRow[]>([])
  const [isDirty, setIsDirty] = useState(false)
  const [liveRegulationCheck, setLiveRegulationCheck] = useState(true)
  const [validationModalOpen, setValidationModalOpen] = useState(false)
  const [validationBannerVisible, setValidationBannerVisible] = useState(false)

  // Load Gradebook
  async function loadGradebook(deptId?: string, progId?: string, semId?: string, subCode?: string, div?: string) {
    setLoading(true)
    try {
      const response = await getGradebookMatrix({
        departmentId: deptId !== undefined ? deptId || undefined : selectedDepartmentId || undefined,
        programId: progId !== undefined ? progId || undefined : selectedProgramId || undefined,
        semesterId: semId !== undefined ? semId || undefined : selectedSemesterId || undefined,
        subjectCode: subCode !== undefined ? subCode || undefined : selectedSubjectCode || undefined,
        division: div !== undefined ? div || undefined : selectedDivision || undefined,
      })
      setData(response)
      setRows(response.students)
      setIsDirty(false)

      if (response.selectedDepartment) setSelectedDepartmentId(response.selectedDepartment.id)
      if (response.selectedProgram) setSelectedProgramId(response.selectedProgram.id)
      if (response.selectedSemester) setSelectedSemesterId(response.selectedSemester.id)
      else setSelectedSemesterId('')
      if (response.selectedSubject) setSelectedSubjectCode(response.selectedSubject.code)
      else setSelectedSubjectCode('')
      if (response.selectedDivision) setSelectedDivision(response.selectedDivision)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to load gradebook', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadGradebook()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleDepartmentChange(newDeptId: string) {
    setSelectedDepartmentId(newDeptId)
    setSelectedProgramId('')
    setSelectedSemesterId('')
    setSelectedSubjectCode('')
    setSelectedDivision('all')
    loadGradebook(newDeptId, '', '', '', 'all')
  }

  function handleProgramChange(newProgramId: string) {
    setSelectedProgramId(newProgramId)
    setSelectedSemesterId('')
    setSelectedSubjectCode('')
    setSelectedDivision('all')
    loadGradebook(selectedDepartmentId, newProgramId, '', '', 'all')
  }

  function handleSemesterChange(newSemesterId: string) {
    setSelectedSemesterId(newSemesterId)
    setSelectedSubjectCode('')
    loadGradebook(selectedDepartmentId, selectedProgramId, newSemesterId, '', selectedDivision)
  }

  function handleSubjectChange(newSubjectCode: string) {
    setSelectedSubjectCode(newSubjectCode)
    loadGradebook(selectedDepartmentId, selectedProgramId, selectedSemesterId, newSubjectCode, selectedDivision)
  }

  function handleDivisionChange(newDivision: string) {
    setSelectedDivision(newDivision)
    loadGradebook(selectedDepartmentId, selectedProgramId, selectedSemesterId, selectedSubjectCode, newDivision)
  }

  // Update cell mark
  function updateStudentMarks(
    studentId: string,
    field: 'internalMarks' | 'midSemMarks' | 'endSemMarks',
    rawValue: string
  ) {
    const num = Math.max(0, parseInt(rawValue, 10) || 0)
    setRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r

        const maxLimits = { internalMarks: 30, midSemMarks: 20, endSemMarks: 50 }
        const clamped = Math.min(maxLimits[field], num)

        const internal = field === 'internalMarks' ? clamped : r.internalMarks
        const midSem = field === 'midSemMarks' ? clamped : r.midSemMarks
        const endSem = field === 'endSemMarks' ? clamped : r.endSemMarks

        let total = internal + midSem + endSem
        let graceMarksApplied = r.graceMarksApplied || 0
        let status: 'passed' | 'passed_with_grace' | 'failed' = 'passed'

        if (total >= 35 && total < 40) {
          graceMarksApplied = 40 - total
          total = 40
          status = 'passed_with_grace'
        } else if (total < 40) {
          status = 'failed'
          graceMarksApplied = 0
        } else {
          graceMarksApplied = 0
        }

        const { grade, gradePoints } = calculateGrade(total)

        return {
          ...r,
          [field]: clamped,
          totalMarks: total,
          grade,
          gradePoints,
          status,
          marksEntered: true,
          graceMarksApplied: graceMarksApplied > 0 ? graceMarksApplied : undefined,
          isCustomSaved: false, // marked modified
        }
      })
    )
    setIsDirty(true)
  }

  // Quick Action: Apply grace marks to all borderline students (35-39)
  function applyGraceToAll() {
    let count = 0
    setRows((prev) =>
      prev.map((r) => {
        if (r.marksEntered === false || r.status === 'pending') return r
        const raw = r.internalMarks + r.midSemMarks + r.endSemMarks
        if (raw >= 35 && raw < 40) {
          count++
          return {
            ...r,
            totalMarks: 40,
            status: 'passed_with_grace',
            graceMarksApplied: 40 - raw,
            grade: 'C',
            gradePoints: 5,
            marksEntered: true,
            isCustomSaved: false,
          }
        }
        return r
      })
    )
    setIsDirty(true)
    if (count > 0) {
      showToast(`Grace marks applied for ${count} borderline students.`, 'success')
    } else {
      showToast('No students currently eligible for borderline grace marks in this subject.')
    }
  }

  async function handleDownloadMarksSheet() {
    if (!selectedProgramId || !selectedSubjectCode) {
      showToast('Select a program and subject first.', 'error')
      return
    }
    setDownloadingSheet(true)
    try {
      const { blob, filename } = await downloadGradebookTemplate({
        departmentId: selectedDepartmentId || undefined,
        programId: selectedProgramId,
        semesterId: selectedSemesterId || undefined,
        subjectCode: selectedSubjectCode,
        division: selectedDivision,
      })
      triggerBlobDownload(blob, filename)
      showToast('Marks entry sheet downloaded.')
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to download marks sheet.', 'error')
    } finally {
      setDownloadingSheet(false)
    }
  }

  async function handleImportMarksFile(file: File) {
    if (!selectedProgramId || !selectedSubjectCode) {
      showToast('Select a program and subject before importing marks.', 'error')
      return
    }
    setImportingSheet(true)
    try {
      const res = await importGradebookMarks(file, {
        programId: selectedProgramId,
        semesterId: selectedSemesterId || undefined,
        subjectCode: selectedSubjectCode,
        subjectName: data?.selectedSubject?.name,
      })
      showToast(
        res.skippedCount > 0
          ? `Imported marks for ${res.savedCount} student(s); ${res.skippedCount} skipped.`
          : `Imported marks for ${res.savedCount} student(s) in ${res.subjectCode}.`,
        'success'
      )
      await loadGradebook(selectedDepartmentId, selectedProgramId, selectedSemesterId, selectedSubjectCode, selectedDivision)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to import marks sheet.', 'error')
    } finally {
      setImportingSheet(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const validationCheck = useMemo(() => {
    const missingRows = rows.filter((r) => r.marksEntered === false || r.status === 'pending')
    const unappliedGraceRows = rows.filter((r) => {
      if (r.marksEntered === false || r.status === 'pending') return false
      const raw = r.internalMarks + r.midSemMarks + r.endSemMarks
      return raw >= 35 && raw < 40 && r.status !== 'passed_with_grace'
    })
    const isBlocked = !liveRegulationCheck || missingRows.length > 0
    return {
      missingRows,
      unappliedGraceRows,
      regulationOff: !liveRegulationCheck,
      isBlocked,
      hasWarnings: isBlocked || unappliedGraceRows.length > 0,
    }
  }, [rows, liveRegulationCheck])

  function handleRequestSubmitToHod() {
    if (rows.length === 0) return
    if (validationCheck.hasWarnings) {
      setValidationBannerVisible(true)
      setValidationModalOpen(true)
      return
    }
    setValidationBannerVisible(false)
    handleSave(true)
  }

  // Save handler
  async function handleSave(submitForModeration = false) {
    if (!data?.selectedSubject) return

    const enteredRows = rows.filter((r) => r.marksEntered !== false && r.status !== 'pending')
    if (enteredRows.length === 0) {
      showToast('Enter marks for at least one student before saving.', 'error')
      return
    }

    if (submitForModeration) setSubmitting(true)
    else setSaving(true)

    try {
      const payload = {
        programId: selectedProgramId,
        semesterId: selectedSemesterId,
        subjectCode: data.selectedSubject.code,
        subjectName: data.selectedSubject.name,
        division: selectedDivision,
        entries: enteredRows.map((r) => ({
          studentId: r.studentId,
          internalMarks: r.internalMarks,
          midSemMarks: r.midSemMarks,
          endSemMarks: r.endSemMarks,
          graceMarksApplied: r.graceMarksApplied,
          marksEntered: true,
        })),
        submitForModeration,
      }

      const res = await saveGradebookMatrix(payload)
      setIsDirty(false)
      showToast(
        submitForModeration
          ? `Marks successfully submitted to HOD for formal moderation (${res.savedCount} students).`
          : `Gradebook draft successfully saved for ${res.savedCount} students.`,
        'success'
      )
      // Reload to reflect saved markers
      loadGradebook(selectedDepartmentId, selectedProgramId, selectedSemesterId, selectedSubjectCode, selectedDivision)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to save gradebook.', 'error')
    } finally {
      setSaving(false)
      setSubmitting(false)
    }
  }

  // Filtered rows for table
  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const matchesSearch =
        r.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.email.toLowerCase().includes(searchQuery.toLowerCase())

      if (!matchesSearch) return false

      if (filterStatus === 'passed') return r.status === 'passed'
      if (filterStatus === 'grace') return r.status === 'passed_with_grace'
      if (filterStatus === 'failed') return r.status === 'failed'
      if (filterStatus === 'pending') return r.status === 'pending' || r.marksEntered === false
      return true
    })
  }, [rows, searchQuery, filterStatus])

  // Statistics (calculated over entered rows only, so pending rows don't skew averages)
  const stats = useMemo(() => {
    const entered = rows.filter((r) => r.marksEntered !== false && r.status !== 'pending')
    const pending = rows.length - entered.length
    if (entered.length === 0) return { avg: 0, passRate: 0, passed: 0, failed: 0, grace: 0, pending }
    const totalSum = entered.reduce((acc, r) => acc + r.totalMarks, 0)
    const passed = entered.filter((r) => r.status === 'passed').length
    const grace = entered.filter((r) => r.status === 'passed_with_grace').length
    const failed = entered.filter((r) => r.status === 'failed').length
    return {
      avg: Math.round((totalSum / entered.length) * 10) / 10,
      passRate: Math.round(((passed + grace) / entered.length) * 1000) / 10,
      passed,
      grace,
      failed,
      pending,
    }
  }, [rows])

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#0f172a] p-6 text-white shadow-xl sm:p-8">
        <div className="absolute right-0 top-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300">
                <TableProperties size={13} />
                Continuous Academic Assessment
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-200">
                {selectedDivision === 'all' ? 'All Divisions' : selectedDivision}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                  data?.submissionStatus === 'submitted'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : data?.submissionStatus === 'draft'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                }`}
              >
                {data?.submissionStatus === 'submitted'
                  ? 'Submitted to HOD'
                  : data?.submissionStatus === 'draft'
                    ? 'Draft Saved'
                    : 'Pending Marks'}
              </span>
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Faculty Gradebook Matrix
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              {data?.assignedFaculty ? (
                <>
                  Assigned Faculty: <strong className="text-white">{data.assignedFaculty.name}</strong> ({data.assignedFaculty.email}) ·{' '}
                </>
              ) : null}
              Spreadsheet-style marks entry with live grade compilation, automatic condonation rules, and one-click moderation dispatch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isDirty && (
              <span className="flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-300">
                <AlertTriangle size={13} />
                Unsaved edits
              </span>
            )}
            <button
              onClick={() => handleSave(false)}
              disabled={saving || submitting || rows.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-50"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Save Draft
            </button>
            <button
              onClick={handleRequestSubmitToHod}
              disabled={saving || submitting || rows.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Submit to HOD
            </button>
          </div>
        </div>

        {/* Quick KPI stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-6 sm:grid-cols-4">
          <div className="rounded-xl bg-white/5 p-3 backdrop-blur">
            <span className="text-xs text-slate-400">Total Enrolled</span>
            <p className="font-display text-xl font-bold text-white">{rows.length}</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3 backdrop-blur">
            <span className="text-xs text-slate-400">Class Average</span>
            <p className="font-display text-xl font-bold text-emerald-300">{stats.avg} / 100</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3 backdrop-blur">
            <span className="text-xs text-slate-400">Pass Rate</span>
            <p className="font-display text-xl font-bold text-indigo-300">{stats.passRate}%</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3 backdrop-blur">
            <span className="text-xs text-slate-400">Grace Applied</span>
            <p className="font-display text-xl font-bold text-purple-300">{stats.grace} students</p>
          </div>
        </div>
      </div>

      {/* Selectors & Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {/* Department Select */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Department:</span>
            <select
              value={selectedDepartmentId}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {data?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Program Select */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Program:</span>
            <select
              value={selectedProgramId}
              onChange={(e) => handleProgramChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {data?.programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} - {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Semester Select */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Semester:</span>
            <select
              value={selectedSemesterId}
              onChange={(e) => handleSemesterChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {data?.semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Year {s.year})
                </option>
              ))}
            </select>
          </div>

          {/* Subject Select */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Subject:</span>
            <select
              value={selectedSubjectCode}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {data?.subjects.map((sub) => (
                <option key={sub.id} value={sub.code}>
                  {sub.code} - {sub.name} ({sub.credits} credits)
                </option>
              ))}
            </select>
          </div>

          {/* Division Select */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Division:</span>
            <select
              value={selectedDivision}
              onChange={(e) => handleDivisionChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Divisions</option>
              {(data?.divisions ?? ['Div A']).map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Tools & Grouped Regulation Guardrail */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-1">
            <button
              onClick={handleDownloadMarksSheet}
              disabled={downloadingSheet || !selectedSubjectCode}
              title="Download pre-populated Excel marks entry sheet for this department, program & subject"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              {downloadingSheet ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />}
              Marks Sheet (.xlsx)
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importingSheet || !selectedSubjectCode}
              title="Upload completed Excel marks sheet for this subject"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              {importingSheet ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              Import Marks (.xlsx)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleImportMarksFile(f)
              }}
            />
          </div>

          <div
            className={`flex flex-wrap items-center gap-1.5 rounded-xl border p-1 ${
              liveRegulationCheck
                ? 'border-indigo-200 bg-indigo-50/60'
                : 'border-amber-300 bg-amber-50/80'
            }`}
          >
            <button
              onClick={() => setLiveRegulationCheck((prev) => !prev)}
              title="Toggle live LJ University regulation evaluation (attendance thresholds, pass/fail criteria, grace eligibility)"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                liveRegulationCheck
                  ? 'border-indigo-300 bg-white text-indigo-700 shadow-2xs'
                  : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Sliders size={13} className={liveRegulationCheck ? 'text-indigo-600' : 'text-amber-600'} />
              <span>⚡ Regulation Check: {liveRegulationCheck ? 'ON' : 'OFF'}</span>
            </button>
            <button
              onClick={applyGraceToAll}
              title="Apply LJ University passing & grace condonation rules (35-39 -> 40) across all entered students"
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-purple-700"
            >
              <Sparkles size={13} />
              Apply Rules to All
            </button>
            <span
              className={`px-2 text-[11px] font-bold ${
                !validationCheck.isBlocked ? 'text-emerald-700' : 'text-amber-800'
              }`}
            >
              {!liveRegulationCheck
                ? 'Check OFF'
                : validationCheck.missingRows.length > 0
                  ? `${validationCheck.missingRows.length} Pending`
                  : 'Verified'}
            </span>
          </div>

          <button
            onClick={() => loadGradebook()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            title="Reload from server"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {validationBannerVisible && validationCheck.hasWarnings && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-2xs sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Pre-Submission Validation Required before HOD Dispatch</p>
              <p className="mt-0.5 text-amber-900">
                {validationCheck.regulationOff && 'Regulation Check is currently OFF. '}
                {validationCheck.missingRows.length > 0 &&
                  `${validationCheck.missingRows.length} student(s) still have missing marks (${validationCheck.missingRows
                    .slice(0, 4)
                    .map((r) => r.studentCode)
                    .join(', ')}${validationCheck.missingRows.length > 4 ? '…' : ''}). `}
                {validationCheck.unappliedGraceRows.length > 0 &&
                  `${validationCheck.unappliedGraceRows.length} borderline student(s) qualify for grace rules.`}
              </p>
            </div>
          </div>
          <button
            onClick={() => setValidationModalOpen(true)}
            className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-100"
          >
            Review Issues
          </button>
        </div>
      )}

      {liveRegulationCheck && (
        <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-sky-50/50 to-white px-4 py-2.5 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2 font-medium">
            <span className="flex h-2 w-2 rounded-full bg-indigo-600 animate-pulse" />
            <span><strong>LJ University Regulation Engine Active:</strong> Enforcing 75% attendance threshold (condonable to 65% with Dean approval), 40% minimum pass score, and up to 5 grace marks.</span>
          </div>
          <span className="font-mono text-[11px] font-bold text-indigo-700 uppercase tracking-wide">
            {data?.selectedRegulation?.code
              ? `${data.selectedRegulation.code} · REG-${data?.selectedDepartment?.code ?? 'LJ'}-2024`
              : `REG-${data?.selectedDepartment?.code ?? 'LJ'}-2024`}
          </span>
        </div>
      )}

      {/* Subject Marks Breakdown Quick Summary */}
      {data?.subjectSummary && data.subjectSummary.appearedCount > 0 && (
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:grid-cols-6">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Appeared</p>
            <p className="font-display text-sm font-bold text-slate-900">
              {data.subjectSummary.appearedCount} / {rows.length}
            </p>
          </div>
          <div className="rounded-lg bg-indigo-50/70 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">Internal Avg (/30)</p>
            <p className="font-display text-sm font-bold text-indigo-900">{data.subjectSummary.internalAvg}</p>
          </div>
          <div className="rounded-lg bg-sky-50/70 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">Mid-Sem Avg (/20)</p>
            <p className="font-display text-sm font-bold text-sky-900">{data.subjectSummary.midSemAvg}</p>
          </div>
          <div className="rounded-lg bg-emerald-50/70 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">End-Sem Avg (/50)</p>
            <p className="font-display text-sm font-bold text-emerald-900">{data.subjectSummary.endSemAvg}</p>
          </div>
          <div className="rounded-lg bg-amber-50/70 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">High / Low</p>
            <p className="font-display text-sm font-bold text-amber-900">
              {data.subjectSummary.highest} / {data.subjectSummary.lowest}
            </p>
          </div>
          <div className="rounded-lg bg-purple-50/70 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-purple-700">Subject Pass %</p>
            <p className="font-display text-sm font-bold text-purple-900">
              {data.subjectSummary.passRate}% ({data.subjectSummary.failedCount} fail)
            </p>
          </div>
        </div>
      )}

      {/* Table search & status filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Search students by name, roll no, email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-4 text-xs text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'passed', 'grace', 'failed', 'pending'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                filterStatus === st
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {st === 'grace' ? 'Passed with Grace' : st === 'pending' ? `Pending (${stats.pending})` : st}
            </button>
          ))}
        </div>
      </div>

      {/* Gradebook Matrix Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-indigo-600" size={32} />
            <p className="text-xs font-medium text-slate-500">Compiling gradebook marks...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center">
            <BookOpen className="text-slate-300" size={36} />
            <p className="mt-2 text-sm font-semibold text-slate-700">No students found</p>
            <p className="text-xs text-slate-500">Try adjusting your filters or search query.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/75 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 pl-6 pr-2">Student</th>
                  <th className="px-3 py-3.5 text-center">Attendance</th>
                  <th className="px-3 py-3.5 text-center">Internal (/30)</th>
                  <th className="px-3 py-3.5 text-center">Mid-Sem (/20)</th>
                  <th className="px-3 py-3.5 text-center">End-Sem (/50)</th>
                  <th className="px-3 py-3.5 text-center">Total (/100)</th>
                  <th className="px-3 py-3.5 text-center">Grade</th>
                  <th className="px-3 py-3.5 text-center">Status</th>
                  {liveRegulationCheck && <th className="px-3 py-3.5 text-center">LJ Regulation Audit</th>}
                  <th className="py-3.5 pl-2 pr-6 text-right">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((stu) => {
                  return (
                    <tr key={stu.studentId} className="transition hover:bg-slate-50/60">
                      {/* Student info */}
                      <td className="py-3.5 pl-6 pr-2">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 font-display text-xs font-bold text-slate-700">
                            {stu.studentName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{stu.studentName}</p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {stu.studentCode} • {stu.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Attendance */}
                      <td className="px-3 py-3.5 text-center">
                        {(() => {
                          const att = stu.attendance != null ? stu.attendance : 85
                          const isDetained = att < 65
                          const isShortage = att >= 65 && att < 75
                          return (
                            <span
                              title={
                                isDetained
                                  ? 'Attendance below 65% — Detained per regulation'
                                  : isShortage
                                  ? 'Shortage between 65%-74% — Requires medical condonation'
                                  : 'Attendance >= 75% — Eligible'
                              }
                              className={`inline-block font-mono text-xs font-bold rounded-md px-2 py-0.5 border ${
                                isDetained
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : isShortage
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {att}%
                            </span>
                          )
                        })()}
                      </td>

                      {/* Internal Input (/30) */}
                      <td className="px-3 py-3.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          placeholder="—"
                          value={stu.marksEntered === false ? '' : stu.internalMarks}
                          onChange={(e) => updateStudentMarks(stu.studentId, 'internalMarks', e.target.value)}
                          className="w-16 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-xs font-semibold text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </td>

                      {/* Mid-Sem Input (/20) */}
                      <td className="px-3 py-3.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          placeholder="—"
                          value={stu.marksEntered === false ? '' : stu.midSemMarks}
                          onChange={(e) => updateStudentMarks(stu.studentId, 'midSemMarks', e.target.value)}
                          className="w-16 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-xs font-semibold text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </td>

                      {/* End-Sem Input (/50) */}
                      <td className="px-3 py-3.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          placeholder="—"
                          value={stu.marksEntered === false ? '' : stu.endSemMarks}
                          onChange={(e) => updateStudentMarks(stu.studentId, 'endSemMarks', e.target.value)}
                          className="w-16 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-xs font-semibold text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </td>

                      {/* Total */}
                      <td className="px-3 py-3.5 text-center">
                        <span className={`font-mono text-sm font-bold ${stu.marksEntered === false ? 'text-slate-400' : 'text-slate-900'}`}>
                          {stu.marksEntered === false ? '—' : stu.totalMarks}
                        </span>
                      </td>

                      {/* Grade Badge */}
                      <td className="px-3 py-3.5 text-center">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 font-display text-xs font-bold ${
                            gradeBadgeColors[stu.grade] || 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}
                        >
                          {stu.marksEntered === false ? '—' : `${stu.grade} (${stu.gradePoints})`}
                        </span>
                      </td>

                      {/* Status Badge */}
                      <td className="px-3 py-3.5 text-center">
                        {stu.status === 'pending' || stu.marksEntered === false ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Pending
                          </span>
                        ) : stu.status === 'passed_with_grace' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                            <Sparkles size={10} />
                            Grace (+{stu.graceMarksApplied})
                          </span>
                        ) : stu.status === 'passed' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 size={10} />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                            Failed
                          </span>
                        )}
                      </td>

                      {/* LJ Regulation Audit */}
                      {liveRegulationCheck && (
                        <td className="px-3 py-3.5 text-center">
                          {(() => {
                            const att = stu.attendance != null ? stu.attendance : 85
                            if (att < 65) {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  <AlertTriangle size={11} /> Detained
                                </span>
                              )
                            }
                            if (att < 75) {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                  <AlertCircle size={11} /> Needs Condonation
                                </span>
                              )
                            }
                            if (stu.status === 'pending' || stu.marksEntered === false) {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                  Awaiting Marks
                                </span>
                              )
                            }
                            if (stu.status === 'passed_with_grace') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                                  <Sparkles size={11} /> Grace Pass
                                </span>
                              )
                            }
                            if (stu.status === 'failed') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  <AlertCircle size={11} /> Fail (Remedial)
                                </span>
                              )
                            }
                            return (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <CheckCircle2 size={11} /> Eligible & Passed
                              </span>
                            )
                          })()}
                        </td>
                      )}

                      {/* Audit */}
                      <td className="py-3.5 pl-2 pr-6 text-right">
                        {stu.isCustomSaved ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                            <CheckCircle2 size={12} /> Saved
                          </span>
                        ) : stu.marksEntered === false ? (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Not Entered
                          </span>
                        ) : (
                          <span className="text-[11px] text-amber-600 font-medium">
                            Draft
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer info */}
        <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/50 p-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-emerald-600" />
            <span>Scores entered directly sync with official student marksheets, transcripts, and verified QR records.</span>
          </div>
          <span>Showing {filteredRows.length} of {rows.length} students</span>
        </div>
      </div>

      {/* Pre-Submission Validation Guardrail Modal */}
      <Modal
        open={validationModalOpen}
        title="Pre-Submission Validation Guardrail"
        description="Complete all required marks and regulation checks before dispatching this subject to the HOD."
        onClose={() => setValidationModalOpen(false)}
        widthClassName="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          {validationCheck.regulationOff && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">1. Live Regulation Check is OFF</p>
                <button
                  type="button"
                  onClick={() => setLiveRegulationCheck(true)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                >
                  Turn ON Regulation Check
                </button>
              </div>
              <p className="mt-1 text-amber-900">
                Faculty must verify attendance thresholds, pass scores, and grace rules before HOD submission.
              </p>
            </div>
          )}

          {validationCheck.missingRows.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-950">
              <p className="font-bold">
                Missing Student Marks ({validationCheck.missingRows.length} of {rows.length} students)
              </p>
              <p className="mt-0.5 text-rose-800">
                Enter Internal, Mid-Sem, and End-Sem marks (or import via Excel) for the following students:
              </p>
              <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-rose-200 bg-white divide-y divide-rose-100">
                {validationCheck.missingRows.slice(0, 12).map((r) => (
                  <div key={r.studentId} className="flex items-center justify-between px-3 py-1.5">
                    <span className="font-semibold text-slate-900">{r.studentName}</span>
                    <span className="font-mono text-[11px] text-rose-700">{r.studentCode}</span>
                  </div>
                ))}
                {validationCheck.missingRows.length > 12 && (
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500">
                    +{validationCheck.missingRows.length - 12} more pending students
                  </div>
                )}
              </div>
            </div>
          )}

          {validationCheck.unappliedGraceRows.length > 0 && (
            <div className="rounded-xl border border-purple-200 bg-purple-50 p-3.5 text-purple-950">
              <p className="font-bold">
                Borderline Students Eligible for Grace Rules ({validationCheck.unappliedGraceRows.length})
              </p>
              <p className="mt-1 text-purple-800">
                Apply LJ University grace condonation (35–39 → 40) before submitting to HOD.
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => {
                setFilterStatus('pending')
                setValidationModalOpen(false)
              }}
              className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Filter Missing Rows
            </button>
            {!validationCheck.isBlocked && validationCheck.unappliedGraceRows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyGraceToAll()
                  setValidationModalOpen(false)
                }}
                className="rounded-lg bg-purple-600 px-4 py-2 font-bold text-white hover:bg-purple-700"
              >
                Apply Rules to All
              </button>
            )}
            <button
              type="button"
              onClick={() => setValidationModalOpen(false)}
              className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
