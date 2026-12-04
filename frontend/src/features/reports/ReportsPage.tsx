import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  Loader2,
  Trash2,
  Users,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import EmptyState from '@/components/ui/EmptyState'
import FormField, { inputClassName } from '@/components/ui/FormField'
import * as reportsApi from '@/api/reports'
import * as regulationsApi from '@/api/regulations'
import * as programsApi from '@/api/programs'
import { ApiRequestError } from '@/api/client'
import type { RegulationWithRuleCount } from '@/api/regulations'
import type { FacultyPerformanceResponse, SubjectAnalyticsResponse } from '@/api/reports'
import type { Program, ReportSummary } from '@/types'

const reportTypes = [
  { id: 'eligibility-summary', label: 'Eligibility Summary' },
  { id: 'attendance-audit', label: 'Attendance Audit' },
  { id: 'promotion-outcomes', label: 'Promotion Outcomes' },
  { id: 'regulation-compliance', label: 'Regulation Compliance' },
] as const

const formatExtension: Record<ReportSummary['format'], string> = { csv: 'csv', pdf: 'pdf', excel: 'xlsx' }

const schema = z.object({
  reportType: z.enum(['eligibility-summary', 'attendance-audit', 'promotion-outcomes', 'regulation-compliance']),
  programId: z.string().min(1, 'Select a program.'),
  regulationId: z.string().min(1, 'Select a regulation.'),
  format: z.enum(['csv', 'pdf', 'excel']),
})

type FormValues = z.infer<typeof schema>
const formFields: (keyof FormValues)[] = ['reportType', 'programId', 'regulationId', 'format']

type ReportsTab = 'subjects' | 'faculty' | 'compliance'

export default function ReportsPage() {
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState<ReportsTab>('subjects')

  // Compliance Reports state (existing)
  const [regulations, setRegulations] = useState<RegulationWithRuleCount[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [history, setHistory] = useState<ReportSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  // Subject Analytics state
  const [subAnalytics, setSubAnalytics] = useState<SubjectAnalyticsResponse | null>(null)
  const [subLoading, setSubLoading] = useState(true)
  const [subDept, setSubDept] = useState('all')
  const [subProg, setSubProg] = useState('all')
  const [subSem, setSubSem] = useState('all')
  const [subDiv, setSubDiv] = useState('all')
  const [exportingAnalytics, setExportingAnalytics] = useState(false)

  // Faculty Performance state
  const [facPerf, setFacPerf] = useState<FacultyPerformanceResponse | null>(null)
  const [facLoading, setFacLoading] = useState(false)
  const [facDept, setFacDept] = useState('all')
  const [facSem, setFacSem] = useState('all')
  const [facDiv, setFacDiv] = useState('all')

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { reportType: 'eligibility-summary', programId: '', regulationId: '', format: 'csv' },
  })

  async function loadData() {
    setLoading(true)
    setLoadError('')
    try {
      const [regRows, progRows, historyRows] = await Promise.all([
        regulationsApi.list(),
        programsApi.list(),
        reportsApi.list(),
      ])
      setRegulations(regRows)
      setPrograms(progRows)
      setHistory(historyRows)
    } catch (err) {
      setLoadError(err instanceof ApiRequestError ? err.message : 'Failed to load reports.')
    } finally {
      setLoading(false)
    }
  }

  async function loadSubjectAnalytics() {
    setSubLoading(true)
    try {
      const res = await reportsApi.getSubjectAnalytics({
        departmentId: subDept !== 'all' ? subDept : undefined,
        programId: subProg !== 'all' ? subProg : undefined,
        semesterName: subSem !== 'all' ? subSem : undefined,
        division: subDiv !== 'all' ? subDiv : undefined,
      })
      setSubAnalytics(res)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to load subject analytics.', 'error')
    } finally {
      setSubLoading(false)
    }
  }

  async function loadFacultyPerformance() {
    setFacLoading(true)
    try {
      const res = await reportsApi.getFacultyPerformance({
        departmentId: facDept !== 'all' ? facDept : undefined,
        semesterName: facSem !== 'all' ? facSem : undefined,
        division: facDiv !== 'all' ? facDiv : undefined,
      })
      setFacPerf(res)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to load faculty performance.', 'error')
    } finally {
      setFacLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (activeTab === 'subjects') loadSubjectAnalytics()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, subDept, subProg, subSem, subDiv])

  useEffect(() => {
    if (activeTab === 'faculty') loadFacultyPerformance()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, facDept, facSem, facDiv])

  const filteredSubPrograms = useMemo(() => {
    if (!subAnalytics) return []
    if (subDept === 'all') return subAnalytics.programs
    return subAnalytics.programs.filter((p) => p.departmentId === subDept)
  }, [subAnalytics, subDept])

  async function handleExportAnalytics(type: 'subjects' | 'faculty', format: 'csv' | 'pdf' = 'csv') {
    setExportingAnalytics(true)
    try {
      const { blob, filename } = await reportsApi.exportAnalytics(
        type,
        type === 'subjects'
          ? {
              departmentId: subDept !== 'all' ? subDept : undefined,
              programId: subProg !== 'all' ? subProg : undefined,
              semesterName: subSem !== 'all' ? subSem : undefined,
              division: subDiv !== 'all' ? subDiv : undefined,
              format,
            }
          : {
              departmentId: facDept !== 'all' ? facDept : undefined,
              semesterName: facSem !== 'all' ? facSem : undefined,
              division: facDiv !== 'all' ? facDiv : undefined,
              format,
            },
      )
      reportsApi.triggerBlobDownload(blob, filename)
      showToast(`Exported ${type === 'subjects' ? 'Subject Marks Analytics' : 'Faculty Performance'} (${format.toUpperCase()}) report.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to export analytics report.', 'error')
    } finally {
      setExportingAnalytics(false)
    }
  }

  async function downloadReport(item: ReportSummary) {
    setDownloadingId(item.id)
    try {
      const { blob, filename } = await reportsApi.download(item.id, `${item.reportType}-${item.id}.${formatExtension[item.format]}`)
      reportsApi.triggerBlobDownload(blob, filename)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to download report.', 'error')
    } finally {
      setDownloadingId(null)
    }
  }

  async function onSubmit(values: FormValues) {
    setIsGenerating(true)
    try {
      const created = await reportsApi.generate(values)
      setHistory((prev) => [created, ...prev])
      showToast(`${reportTypes.find((t) => t.id === created.reportType)?.label} generated.`)
      await downloadReport(created)
    } catch (err) {
      if (err instanceof ApiRequestError && err.fieldErrors) {
        for (const [field, message] of Object.entries(err.fieldErrors)) {
          if (formFields.includes(field as keyof FormValues)) {
            setError(field as keyof FormValues, { message })
          }
        }
      } else {
        showToast(err instanceof ApiRequestError ? err.message : 'Failed to generate report.', 'error')
      }
    } finally {
      setIsGenerating(false)
    }
  }

  async function removeReport(item: ReportSummary) {
    try {
      await reportsApi.remove(item.id)
      setHistory((prev) => prev.filter((h) => h.id !== item.id))
      showToast('Report removed from history.')
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to remove report.', 'error')
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-[#475569]" size={28} />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-[1440px] px-5 pb-10 pt-8 sm:px-9 lg:px-12">
        <EmptyState icon={AlertCircle} title="Couldn't load reports" description={loadError} action={{ label: 'Retry', onClick: loadData }} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-9 lg:px-12">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#4f46e5]">Analytics &amp; Insights</p>
          <h1 className="font-display text-[32px] font-bold tracking-[-0.04em] text-[#0f172a]">Reports &amp; Performance</h1>
          <p className="mt-2 text-sm text-[#64748b]">
            Subject-wise internal/external marks breakdown, faculty teaching outcomes, and regulatory compliance reports.
          </p>
        </div>

        {activeTab === 'subjects' || activeTab === 'faculty' ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleExportAnalytics(activeTab, 'csv')}
              disabled={exportingAnalytics}
              className="flex w-fit items-center gap-2 rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0f172a] shadow-2xs transition hover:bg-[#f8fafc] disabled:opacity-60"
            >
              {exportingAnalytics ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
              Export CSV
            </button>
            <button
              onClick={() => handleExportAnalytics(activeTab, 'pdf')}
              disabled={exportingAnalytics}
              className="flex w-fit items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1e293b] disabled:opacity-60"
            >
              {exportingAnalytics ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Export Report (.pdf)
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              if (history.length > 0) {
                downloadReport(history[0])
              } else {
                handleSubmit(onSubmit)()
              }
            }}
            disabled={isGenerating || (history.length === 0 && (regulations.length === 0 || programs.length === 0))}
            className="flex w-fit items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1e293b] disabled:opacity-60"
          >
            {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Export Report
          </button>
        )}
      </div>

      {/* Section Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-[#e2e8f0] pb-3">
        <button
          onClick={() => setActiveTab('subjects')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'subjects'
              ? 'bg-[#0f172a] text-white shadow-xs'
              : 'bg-white text-[#475569] border border-[#e2e8f0] hover:bg-[#f8fafc]'
          }`}
        >
          <BarChart3 size={14} /> Subject-Wise Marks Analytics
        </button>
        <button
          onClick={() => setActiveTab('faculty')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'faculty'
              ? 'bg-[#4338ca] text-white shadow-xs'
              : 'bg-white text-[#475569] border border-[#e2e8f0] hover:bg-[#f8fafc]'
          }`}
        >
          <Users size={14} /> Faculty Performance Scorecard
        </button>
        <button
          onClick={() => setActiveTab('compliance')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'compliance'
              ? 'bg-[#0f172a] text-white shadow-xs'
              : 'bg-white text-[#475569] border border-[#e2e8f0] hover:bg-[#f8fafc]'
          }`}
        >
          <FileBarChart size={14} /> Compliance &amp; Audit Reports
        </button>
      </div>

      {/* TAB 1: SUBJECT-WISE MARKS ANALYTICS */}
      {activeTab === 'subjects' && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-2xs">
            <select
              value={subDept}
              onChange={(e) => {
                setSubDept(e.target.value)
                setSubProg('all')
              }}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Departments</option>
              {subAnalytics?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={subProg}
              onChange={(e) => setSubProg(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Programs</option>
              {filteredSubPrograms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <select
              value={subSem}
              onChange={(e) => setSubSem(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Semesters</option>
              {subAnalytics?.semesterNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={subDiv}
              onChange={(e) => setSubDiv(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Divisions</option>
              {(subAnalytics?.divisions ?? ['Div A']).map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
          </div>

          {/* KPI Strip */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
              <p className="text-xs font-semibold text-[#64748b]">Evaluated Subjects</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#0f172a]">
                {subAnalytics?.summary.evaluatedSubjects ?? 0}
                <span className="ml-1 text-xs font-normal text-[#94a3b8]">/ {subAnalytics?.summary.totalSubjects ?? 0}</span>
              </p>
            </div>
            <div className="rounded-xl border border-[#e0e7ff] bg-[#eef2ff] p-4">
              <p className="text-xs font-semibold text-[#4338ca]">Average Subject Score</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#312e81]">
                {subAnalytics?.summary.overallAvg ?? 0} <span className="text-xs font-normal">/ 100</span>
              </p>
            </div>
            <div className="rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-4">
              <p className="text-xs font-semibold text-[#166534]">Overall Subject Pass Rate</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#15803d]">
                {subAnalytics?.summary.overallPassRate ?? 0}%
              </p>
              {subAnalytics?.summary.cohortClearPassRate !== undefined && (
                <p className="mt-0.5 text-[11px] font-medium text-[#166534]/80">
                  Student Clear Pass (0 Backlogs): <strong>{subAnalytics.summary.cohortClearPassRate}%</strong> · matches Ranks
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4">
              <p className="text-xs font-semibold text-[#92400e]">Bottleneck Subjects (&lt;80% pass)</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#b45309]">
                {subAnalytics?.summary.bottleneckCount ?? 0}
              </p>
            </div>
          </div>

          {subLoading ? (
            <div className="flex min-h-[30vh] items-center justify-center rounded-xl border border-[#e2e8f0] bg-white">
              <Loader2 className="animate-spin text-[#4f46e5]" size={26} />
            </div>
          ) : !subAnalytics || subAnalytics.subjects.length === 0 ? (
            <EmptyState icon={BookOpen} title="No subjects found" description="Try adjusting department, program, or semester filters." />
          ) : (
            <>
              {/* Visual Component Comparison: Internal (/30) vs External (/70) */}
              <section className="rounded-xl border border-[#e2e8f0] bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0f172a]">Internal vs. External Score Averages</h2>
                    <p className="text-xs text-[#64748b]">
                      Visual comparison of Internal (/30), Mid-Sem (/20), and End-Sem (/50) averages across top evaluated subjects.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-semibold">
                    <span className="flex items-center gap-1.5 text-[#4338ca]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#4f46e5]" /> Internal (/30)
                    </span>
                    <span className="flex items-center gap-1.5 text-[#0369a1]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#0ea5e9]" /> Mid-Sem (/20)
                    </span>
                    <span className="flex items-center gap-1.5 text-[#15803d]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" /> End-Sem (/50)
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  {subAnalytics.subjects
                    .filter((s) => s.appearedCount > 0)
                    .slice(0, 10)
                    .map((s) => (
                      <div key={s.subjectId} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[240px_1fr_90px]">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#0f172a]">
                            <span className="font-mono text-[#4338ca]">{s.subjectCode}</span> · {s.subjectName}
                          </p>
                          <p className="truncate text-[10px] text-[#64748b]">{s.programCode} ({s.appearedCount} students)</p>
                        </div>
                        <div className="flex h-5 w-full overflow-hidden rounded-md bg-[#f1f5f9]">
                          <div
                            className="bg-[#4f46e5] transition-all"
                            style={{ width: `${s.internalAvg}%` }}
                            title={`Internal Avg: ${s.internalAvg}/30`}
                          />
                          <div
                            className="bg-[#0ea5e9] transition-all"
                            style={{ width: `${s.midSemAvg}%` }}
                            title={`Mid-Sem Avg: ${s.midSemAvg}/20`}
                          />
                          <div
                            className="bg-[#10b981] transition-all"
                            style={{ width: `${s.endSemAvg}%` }}
                            title={`End-Sem Avg: ${s.endSemAvg}/50`}
                          />
                        </div>
                        <div className="text-right font-mono text-xs font-bold text-[#0f172a]">
                          {s.averageTotal} / 100
                        </div>
                      </div>
                    ))}
                </div>
              </section>

              {/* Subject-Wise Breakdown Table */}
              <div className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white shadow-2xs">
                <div className="max-h-[540px] overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[#e2e8f0] bg-[#f1f5f9] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      <tr>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-3 py-3">Program / Sem</th>
                        <th className="px-3 py-3 text-center">Appeared</th>
                        <th className="px-3 py-3 text-center">Internal (/30)</th>
                        <th className="px-3 py-3 text-center">Mid-Sem (/20)</th>
                        <th className="px-3 py-3 text-center">End-Sem (/50)</th>
                        <th className="px-3 py-3 text-center">High / Low</th>
                        <th className="px-3 py-3 text-center">Pass %</th>
                        <th className="px-3 py-3 text-center">Fails</th>
                        <th className="px-4 py-3 text-right">Health</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e2e8f0]">
                      {subAnalytics.subjects.map((sub) => (
                        <tr key={sub.subjectId} className={sub.isBottleneck ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-[#f8fafc]'}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#0f172a]">
                              <span className="font-mono text-[#4338ca]">{sub.subjectCode}</span> — {sub.subjectName}
                            </p>
                            <p className="text-[10px] text-[#64748b]">{sub.departmentName}</p>
                          </td>
                          <td className="px-3 py-3 text-[#475569]">
                            <span className="font-semibold text-[#0f172a]">{sub.programCode}</span> · {sub.semesterName}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-semibold text-[#0f172a]">
                            {sub.appearedCount} / {sub.totalEnrolled}
                          </td>
                          <td className="px-3 py-3 text-center font-mono text-[#4338ca] font-bold">{sub.internalAvg}</td>
                          <td className="px-3 py-3 text-center font-mono text-[#0369a1] font-bold">{sub.midSemAvg}</td>
                          <td className="px-3 py-3 text-center font-mono text-[#15803d] font-bold">{sub.endSemAvg}</td>
                          <td className="px-3 py-3 text-center font-mono text-[#0f172a]">
                            {sub.appearedCount > 0 ? `${sub.highestTotal} / ${sub.lowestTotal}` : '—'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold text-[#0f172a]">
                            {sub.appearedCount > 0 ? `${sub.passPercentage}%` : '—'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold text-[#dc2626]">
                            {sub.failedCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {sub.appearedCount === 0 ? (
                              <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                Pending
                              </span>
                            ) : sub.isBottleneck ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                <AlertTriangle size={11} /> Bottleneck
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <CheckCircle2 size={11} /> Healthy
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: FACULTY PERFORMANCE SCORECARD */}
      {activeTab === 'faculty' && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-2xs">
            <select
              value={facDept}
              onChange={(e) => setFacDept(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Departments</option>
              {facPerf?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={facSem}
              onChange={(e) => setFacSem(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Semesters</option>
              {facPerf?.semesterNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={facDiv}
              onChange={(e) => setFacDiv(e.target.value)}
              className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs font-medium text-[#0f172a] outline-none"
            >
              <option value="all">All Divisions</option>
              {(facPerf?.divisions ?? ['Div A']).map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
          </div>

          {/* KPI Strip */}
          <div className="grid gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
              <p className="text-xs font-semibold text-[#64748b]">Active Faculty</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#0f172a]">{facPerf?.summary.totalFaculty ?? 0}</p>
            </div>
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
              <p className="text-xs font-semibold text-[#64748b]">Course-Division Allocations</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#0f172a]">{facPerf?.summary.totalAllocations ?? 0}</p>
            </div>
            <div className="rounded-xl border border-[#e0e7ff] bg-[#eef2ff] p-4">
              <p className="text-xs font-semibold text-[#4338ca]">Overall Class Avg</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#312e81]">
                {facPerf?.summary.overallAvgScore ?? 0} <span className="text-xs font-normal">/ 100</span>
              </p>
            </div>
            <div className="rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-4">
              <p className="text-xs font-semibold text-[#166534]">Faculty Pass Rate</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#15803d]">{facPerf?.summary.overallPassRate ?? 0}%</p>
            </div>
            <div className="rounded-xl border border-[#cbd5e1] bg-[#f8fafc] p-4">
              <p className="text-xs font-semibold text-[#475569]">Submitted to HOD</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#0f172a]">
                {facPerf?.summary.submittedCount ?? 0}
                <span className="ml-1 text-xs font-normal text-[#64748b]">/ {facPerf?.summary.totalAllocations ?? 0}</span>
              </p>
            </div>
          </div>

          {facLoading ? (
            <div className="flex min-h-[30vh] items-center justify-center rounded-xl border border-[#e2e8f0] bg-white">
              <Loader2 className="animate-spin text-[#4338ca]" size={26} />
            </div>
          ) : !facPerf || facPerf.outcomes.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No faculty allocations found"
              description="Assign faculty to subjects and divisions in Academic Structure -> Faculty Allocations."
            />
          ) : (
            <>
              {/* Faculty Summary Scorecards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {facPerf.facultyScorecards.map((card) => (
                  <div key={card.facultyId} className="rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#0f172a]">{card.facultyName}</p>
                        <p className="truncate text-[11px] text-[#64748b]">{card.departmentName}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#eef2ff] px-2.5 py-0.5 text-[10px] font-bold text-[#4338ca]">
                        {card.coursesCount} courses
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#f8fafc] p-2.5 text-center">
                      <div>
                        <p className="text-[10px] text-[#64748b]">Class Avg</p>
                        <p className="font-mono text-xs font-bold text-[#0f172a]">{card.averageScore}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#64748b]">Avg SGPA</p>
                        <p className="font-mono text-xs font-bold text-[#4338ca]">{card.averageSgpa.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#64748b]">Pass Rate</p>
                        <p className="font-mono text-xs font-bold text-[#15803d]">{card.passRatePercentage}%</p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#64748b]">
                      <span>Divisions: {card.divisions.join(', ')}</span>
                      <span>
                        {card.submittedCount} submitted · {card.draftCount} draft
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Detailed Faculty x Subject x Division Scorecard Table */}
              <div className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white shadow-2xs">
                <div className="max-h-[540px] overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[#e2e8f0] bg-[#f1f5f9] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      <tr>
                        <th className="px-4 py-3">Faculty Member</th>
                        <th className="px-3 py-3">Course &amp; Program</th>
                        <th className="px-3 py-3 text-center">Division</th>
                        <th className="px-3 py-3 text-center">Class Avg</th>
                        <th className="px-3 py-3 text-center">Avg SGPA</th>
                        <th className="px-3 py-3 text-center">Pass Rate</th>
                        <th className="px-3 py-3 text-center">Grade Dist (O/A+/A vs F)</th>
                        <th className="px-4 py-3 text-right">Submission Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e2e8f0]">
                      {facPerf.outcomes.map((o) => (
                        <tr key={o.allocationId} className="hover:bg-[#f8fafc]">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#0f172a]">{o.facultyName}</p>
                            <p className="text-[10px] text-[#64748b]">{o.departmentName}</p>
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-[#0f172a]">
                              <span className="font-mono text-[#4338ca]">{o.subjectCode}</span> — {o.subjectName}
                            </p>
                            <p className="text-[10px] text-[#64748b]">
                              {o.programCode} · {o.semesterName} ({o.evaluatedCount}/{o.assignedStudents} evaluated)
                            </p>
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                              {o.division}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold text-[#0f172a]">
                            {o.evaluatedCount > 0 ? o.classAverageScore : '—'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold text-[#4338ca]">
                            {o.evaluatedCount > 0 ? o.averageSgpa.toFixed(2) : '—'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold text-[#15803d]">
                            {o.evaluatedCount > 0 ? `${o.passRatePercentage}%` : '—'}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 border border-emerald-200">
                                O/A+/A: {o.topGradesCount}
                              </span>
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 border border-rose-200">
                                F: {o.failCount}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {o.submissionStatus === 'submitted' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                <CheckCircle2 size={11} /> Submitted to HOD
                              </span>
                            ) : o.submissionStatus === 'draft' ? (
                              <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
                                Draft
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                Pending
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: EXISTING COMPLIANCE & AUDIT REPORTS */}
      {activeTab === 'compliance' && (
        <>
          <section className="border border-[#e2e8f0] bg-[#ffffff] p-5 sm:p-6">
            <h2 className="mb-4 font-display text-lg font-bold text-[#0f172a]">Generate a report</h2>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4 sm:grid-cols-2">
              <FormField label="Report type" htmlFor="report-type" error={errors.reportType?.message} required>
                <select id="report-type" className={inputClassName} {...register('reportType')}>
                  {reportTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Format" htmlFor="report-format" error={errors.format?.message} required>
                <select id="report-format" className={inputClassName} {...register('format')}>
                  <option value="csv">CSV</option>
                  <option value="pdf">PDF</option>
                  <option value="excel">Excel</option>
                </select>
              </FormField>
              <FormField label="Program" htmlFor="report-program" error={errors.programId?.message} required>
                <select id="report-program" className={inputClassName} {...register('programId')}>
                  <option value="">Select a program</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Regulation" htmlFor="report-regulation" error={errors.regulationId?.message} required>
                <select id="report-regulation" className={inputClassName} {...register('regulationId')}>
                  <option value="">Select a regulation</option>
                  {regulations.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isGenerating || regulations.length === 0 || programs.length === 0}
                  className="flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#1e293b] disabled:cursor-wait disabled:opacity-70"
                >
                  {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <FileBarChart size={15} />}
                  {isGenerating ? 'Generating report...' : 'Generate report'}
                </button>
              </div>
            </form>
          </section>

          <section className="mt-6 border border-[#e2e8f0] bg-[#ffffff] p-5 sm:p-6">
            <h2 className="mb-4 font-display text-lg font-bold text-[#0f172a]">Report history</h2>
            {history.length === 0 ? (
              <EmptyState icon={FileText} title="No reports generated yet" description="Generate your first report using the form above." />
            ) : (
              <div className="space-y-3">
                {history.map((item) => (
                  <div key={item.id} className="flex items-center justify-between border border-[#e2e8f0] bg-white p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f1f5f9] text-[#475569]">
                        {item.format === 'csv' ? <FileSpreadsheet size={16} /> : <FileText size={16} />}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#0f172a]">{reportTypes.find((t) => t.id === item.reportType)?.label}</p>
                        <p className="text-xs text-[#94a3b8]">
                          {item.programName ?? 'Unknown program'} · {item.regulationName ?? 'Unknown regulation'} · {new Date(item.generatedAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => downloadReport(item)}
                        disabled={downloadingId === item.id}
                        className="flex items-center gap-1.5 rounded border border-[#e2e8f0] px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#f1f5f9] disabled:opacity-60"
                      >
                        {downloadingId === item.id ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Download
                      </button>
                      <button onClick={() => removeReport(item)} className="rounded p-1.5 text-[#dc2626] hover:bg-[#fee2e2]" aria-label="Remove report">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
