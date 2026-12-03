import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  PlayCircle,
  Sparkles,
  Users,
  XCircle,
  Search,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { useAuth } from '@/contexts/AuthContext'
import { useAiAssistant } from '@/contexts/AiAssistantContext'
import EmptyState from '@/components/ui/EmptyState'
import FormField, { inputClassName } from '@/components/ui/FormField'
import * as simulatorApi from '@/api/simulator'
import * as regulationsApi from '@/api/regulations'
import * as rulesApi from '@/api/rules'
import * as studentsApi from '@/api/students'
import { ApiRequestError } from '@/api/client'
import { collectConditionFields } from '@/utils/conditionTree'
import { summarizeBatchResults } from '@/utils/batchSummary'
import type { BatchSimulationSummary } from '@/api/simulator'
import type { RegulationWithRuleCount } from '@/api/regulations'
import type { Rule, SimulationResult, Student } from '@/types'

interface EmbeddedSimulatorProps {
  initialRegulationId?: string
  hideRegulationPicker?: boolean
  providedRules?: Rule[]
}

export default function EmbeddedSimulator({
  initialRegulationId,
  hideRegulationPicker = false,
  providedRules,
}: EmbeddedSimulatorProps) {
  const { showToast } = useToast()
  const { user } = useAuth()
  const { presentSummary } = useAiAssistant()
  const isStudent = user?.role === 'student'

  const [mode, setMode] = useState<'single' | 'batch'>('single')
  const [regulations, setRegulations] = useState<RegulationWithRuleCount[]>([])
  const [regulationId, setRegulationId] = useState<string>(initialRegulationId || '')
  const [rules, setRules] = useState<Rule[]>(providedRules || [])
  const [cohortStudents, setCohortStudents] = useState<Student[]>([])
  const [results, setResults] = useState<SimulationResult[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Single scenario state
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({})
  const [selectedStudentId, setSelectedStudentId] = useState<string>('')
  const [isRunning, setIsRunning] = useState(false)
  const [latestResultId, setLatestResultId] = useState<string | null>(null)

  // Batch cohort state
  const [batchSearch, setBatchSearch] = useState('')
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set())
  const [isRunningBatch, setIsRunningBatch] = useState(false)
  const [batchSummary, setBatchSummary] = useState<BatchSimulationSummary | null>(null)

  useEffect(() => {
    if (initialRegulationId) {
      setRegulationId(initialRegulationId)
    }
  }, [initialRegulationId])

  useEffect(() => {
    if (providedRules) {
      setRules(providedRules)
    }
  }, [providedRules])

  async function loadInitial() {
    setLoading(true)
    setLoadError('')
    try {
      const [regRows, studentRows, historyRows] = await Promise.all([
        regulationsApi.list(),
        isStudent ? Promise.resolve([]) : studentsApi.list(),
        simulatorApi.history(),
      ])
      setRegulations(regRows)
      setCohortStudents(studentRows)
      setResults(historyRows)

      const activeRegId = initialRegulationId || regRows[0]?.id || ''
      setRegulationId(activeRegId)

      if (!providedRules && activeRegId) {
        const fetchedRules = await rulesApi.list({ regulationId: activeRegId })
        setRules(fetchedRules)
      }
    } catch (err) {
      setLoadError(err instanceof ApiRequestError ? err.message : 'Failed to load simulator data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadInitial()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Refetch rules when regulationId changes if not provided
  useEffect(() => {
    if (providedRules || !regulationId) return
    rulesApi
      .list({ regulationId })
      .then(setRules)
      .catch(() => {})
  }, [regulationId, providedRules])

  const applicableRules = useMemo(
    () => rules.filter((r) => r.regulationId === regulationId && r.active),
    [rules, regulationId],
  )

  const scenarioFields = useMemo(() => {
    const fields = new Set<string>()
    applicableRules.forEach((rule) => collectConditionFields(rule.conditionTree, fields))
    return Array.from(fields).sort()
  }, [applicableRules])

  // Single scenario runner
  async function runSimulation() {
    if (!regulationId) {
      showToast('Please select a regulation to evaluate.', 'error')
      return
    }
    if (applicableRules.length === 0) {
      showToast('This regulation currently has no active rules to evaluate.', 'error')
      return
    }
    if (isStudent && !user?.studentId) {
      showToast('Your account is not linked to an active student record.', 'error')
      return
    }

    setIsRunning(true)
    try {
      const result = await simulatorApi.run({
        regulationId,
        studentId: isStudent ? user?.studentId : selectedStudentId || undefined,
        customValues: fieldValues,
      })
      setResults((prev) => [result, ...prev])
      setLatestResultId(result.id)
      showToast(`Simulation outcome: ${result.outcome.replace(/_/g, ' ')}`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Evaluation failed.', 'error')
    } finally {
      setIsRunning(false)
    }
  }

  const latestResult = results.find((r) => r.id === latestResultId)

  // Batch students
  const filteredCohort = useMemo(() => {
    const q = batchSearch.trim().toLowerCase()
    if (!q) return cohortStudents
    return cohortStudents.filter(
      (s) => s.name.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q) || s.email.toLowerCase().includes(q),
    )
  }, [cohortStudents, batchSearch])

  const allFilteredSelected = filteredCohort.length > 0 && filteredCohort.every((s) => selectedBatchIds.has(s.id))

  function toggleBatchStudent(id: string) {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllFiltered() {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev)
      if (allFilteredSelected) filteredCohort.forEach((s) => next.delete(s.id))
      else filteredCohort.forEach((s) => next.add(s.id))
      return next
    })
  }

  async function runBatchSimulation() {
    if (!regulationId || applicableRules.length === 0 || selectedBatchIds.size === 0) return
    setIsRunningBatch(true)
    setBatchSummary(null)
    try {
      const summary = await simulatorApi.runBatch({
        regulationId,
        studentIds: [...selectedBatchIds],
        customValues: fieldValues,
      })
      setBatchSummary(summary)
      showToast(`Batch complete: ${summary.succeeded} of ${summary.totalStudents} evaluated.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to run batch evaluation.', 'error')
    } finally {
      setIsRunningBatch(false)
    }
  }

  function summarizeBatchWithAi() {
    if (!batchSummary) return
    const regName = regulations.find((r) => r.id === batchSummary.regulationId)?.name ?? 'this regulation'
    presentSummary(summarizeBatchResults(batchSummary, regName))
  }

  function applyPresetScenario(type: 'pass' | 'borderline' | 'fail') {
    const presets: Record<string, Record<string, string>> = {
      pass: { attendancePercent: '88', marks: '78', cgpa: '8.2', gpa: '8.4', activeBacklogs: '0', shortfallMarks: '0' },
      borderline: { attendancePercent: '75', marks: '42', cgpa: '5.1', gpa: '5.0', activeBacklogs: '2', shortfallMarks: '3' },
      fail: { attendancePercent: '58', marks: '32', cgpa: '3.8', gpa: '3.5', activeBacklogs: '4', shortfallMarks: '8' },
    }
    setFieldValues((prev) => ({ ...prev, ...(presets[type] || {}) }))
  }

  if (loading) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Loader2 className="animate-spin text-slate-400" size={28} />
      </div>
    )
  }

  if (loadError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Could not initialize simulator"
        description={loadError}
        action={{ label: 'Retry', onClick: loadInitial }}
      />
    )
  }

  const selectedRegulation = regulations.find((r) => r.id === regulationId)

  return (
    <div className="space-y-6">
      {/* Sub-header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 font-bold">
              <FlaskConical size={16} />
            </span>
            <h3 className="font-display text-base font-bold text-slate-900">
              {hideRegulationPicker ? 'Regulation Verification & Sandbox' : 'Interactive Academic Simulator'}
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Verify academic criteria against dry-run parameters or live student cohorts without altering official records.
          </p>
        </div>

        {/* Single vs Batch Switcher */}
        <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'single' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PlayCircle size={14} /> Single Scenario
          </button>
          {!isStudent && (
            <button
              type="button"
              onClick={() => setMode('batch')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'batch' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users size={14} /> Cohort Batch ({cohortStudents.length})
            </button>
          )}
        </div>
      </div>

      {/* Regulation picker if not embedded in a fixed regulation view */}
      {!hideRegulationPicker && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">Target Regulation</label>
            <select
              value={regulationId}
              onChange={(e) => {
                setRegulationId(e.target.value)
                setLatestResultId(null)
              }}
              className={`${inputClassName} max-w-md font-medium text-slate-800`}
            >
              {regulations.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code}) — {r.status}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 size={13} /> {applicableRules.length} Active Rules Loaded
            </span>
          </div>
        </div>
      )}

      {/* Active Rules Info Bar */}
      {applicableRules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 p-6 text-center text-sm text-amber-800">
          <AlertCircle className="mx-auto mb-2 text-amber-600" size={24} />
          <p className="font-semibold">No active rules found for this regulation.</p>
          <p className="mt-1 text-xs text-amber-700">Add or activate decision rules before testing simulation outcomes.</p>
        </div>
      ) : mode === 'single' ? (
        /* SINGLE SCENARIO SIMULATION */
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1.3fr]">
          {/* Controls column */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">Scenario Parameters</h4>
                <p className="text-[11px] text-slate-500">Provide test parameters evaluated by active rules</p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-400">Presets:</span>
                <button
                  type="button"
                  onClick={() => applyPresetScenario('pass')}
                  className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  Pass
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetScenario('borderline')}
                  className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-100"
                >
                  Borderline
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetScenario('fail')}
                  className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Fail
                </button>
              </div>
            </div>

            {!isStudent && cohortStudents.length > 0 && (
              <FormField label="Pull Real Student Profile (Optional)" htmlFor="sim-student-select">
                <select
                  id="sim-student-select"
                  className={inputClassName}
                  value={selectedStudentId}
                  onChange={(e) => {
                    const sid = e.target.value
                    setSelectedStudentId(sid)
                    const st = cohortStudents.find((s) => s.id === sid)
                    if (st) {
                      setFieldValues((prev) => ({
                        ...prev,
                        gpa: String(st.gpa ?? ''),
                        cgpa: String(st.gpa ?? ''),
                        attendancePercent: String(st.attendance ?? ''),
                      }))
                    }
                  }}
                >
                  <option value="">— Enter Custom Hypothetical Values —</option>
                  {cohortStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.studentId}) — GPA: {s.gpa}, Att: {s.attendance}%
                    </option>
                  ))}
                </select>
              </FormField>
            )}

            <div className="space-y-3 pt-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                Rule Condition Inputs ({scenarioFields.length})
              </label>

              {scenarioFields.map((fieldName) => (
                <div key={fieldName} className="flex items-center gap-3">
                  <label className="w-40 shrink-0 font-mono text-xs font-semibold text-slate-700 truncate" title={fieldName}>
                    {fieldName}
                  </label>
                  <input
                    type="text"
                    placeholder={`e.g. ${fieldName.includes('Percent') ? '75' : fieldName.includes('Backlog') ? '0' : '50'}`}
                    value={fieldValues[fieldName] ?? ''}
                    onChange={(e) => setFieldValues((prev) => ({ ...prev, [fieldName]: e.target.value }))}
                    className={`${inputClassName} !text-xs font-mono font-medium`}
                  />
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={runSimulation}
                disabled={isRunning}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-50"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="animate-spin" size={15} /> Evaluating Rules...
                  </>
                ) : (
                  <>
                    <PlayCircle size={16} /> Run Evaluation Simulation
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Results column */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h4 className="font-display text-sm font-bold text-slate-900 mb-3 border-b border-slate-100 pb-2">
              Evaluation Outcome & Rule Breakdown
            </h4>

            {!latestResult ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <FlaskConical size={36} className="mb-3 text-slate-300 stroke-1" />
                <p className="font-medium text-sm text-slate-600">No active simulation run</p>
                <p className="text-xs text-slate-400 mt-1 max-w-xs">
                  Set parameters on the left and click "Run Evaluation Simulation" to test against active regulation rules.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Result Hero Banner */}
                <div
                  className={`rounded-2xl border p-4 ${
                    latestResult.outcome.toLowerCase().includes('fail') || latestResult.outcome.toLowerCase().includes('not')
                      ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Decision Outcome</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(latestResult.ranAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    {latestResult.outcome.toLowerCase().includes('fail') || latestResult.outcome.toLowerCase().includes('not') ? (
                      <XCircle className="text-rose-600 shrink-0" size={24} />
                    ) : (
                      <CheckCircle2 className="text-emerald-600 shrink-0" size={24} />
                    )}
                    <span className="font-display text-xl font-extrabold uppercase tracking-tight">
                      {latestResult.outcome.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {latestResult.studentName && (
                    <p className="mt-2 text-xs font-medium text-slate-600">
                      Evaluated for: <strong className="text-slate-800">{latestResult.studentName}</strong> ({latestResult.studentId})
                    </p>
                  )}
                </div>

                {/* Per-rule breakdown */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">Rule Checks ({applicableRules.length})</p>
                  <div className="space-y-2">
                    {applicableRules.map((rule) => {
                      const isPassing = !latestResult.outcome.toLowerCase().includes('fail')
                      return (
                        <div
                          key={rule.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/60 p-3"
                        >
                          <div className="min-w-0 flex-1 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-xs text-slate-900">{rule.name}</span>
                              <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                                {rule.type}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-indigo-700 truncate">
                              Satisfies $\rightarrow$ {rule.outcome}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              isPassing ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isPassing ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                            {isPassing ? 'Satisfied' : 'Triggered'}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* BATCH COHORT SIMULATION */
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-4">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">Select Student Cohort</h4>
                <p className="text-xs text-slate-500">Choose registered students to batch-evaluate against {selectedRegulation?.name}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAllFiltered}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  {allFilteredSelected ? 'Deselect All' : `Select All (${filteredCohort.length})`}
                </button>
                <button
                  type="button"
                  onClick={runBatchSimulation}
                  disabled={isRunningBatch || selectedBatchIds.size === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {isRunningBatch ? <Loader2 className="animate-spin" size={14} /> : <PlayCircle size={14} />}
                  Run Batch ({selectedBatchIds.size})
                </button>
              </div>
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search students by name, ID or email..."
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                className={`${inputClassName} !pl-9 !text-xs`}
              />
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {filteredCohort.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center justify-between p-3 hover:bg-slate-50 cursor-pointer transition text-xs"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedBatchIds.has(s.id)}
                      onChange={() => toggleBatchStudent(s.id)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <p className="font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-400">{s.studentId} · {s.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-right">
                    <span className="font-mono text-[11px] text-slate-600">GPA: {s.gpa}</span>
                    <span className="font-mono text-[11px] text-slate-600">Att: {s.attendance}%</span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Batch Summary Report */}
          {batchSummary && (
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/30 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-indigo-100 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-indigo-600" />
                  <h4 className="font-display text-sm font-bold text-slate-900">Batch Cohort Evaluation Results</h4>
                </div>
                <button
                  type="button"
                  onClick={summarizeBatchWithAi}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 shadow-xs"
                >
                  <Sparkles size={13} /> Summarize with AI
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Total Evaluated</p>
                  <p className="font-display text-xl font-bold text-slate-900">{batchSummary.totalStudents}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Successful Evaluations</p>
                  <p className="font-display text-xl font-bold text-emerald-800">{batchSummary.succeeded}</p>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-indigo-700">Distinct Outcomes</p>
                  <p className="font-display text-xl font-bold text-indigo-800">
                    {Object.keys(batchSummary.outcomeCounts).length}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-rose-700">Failed / Errors</p>
                  <p className="font-display text-xl font-bold text-rose-800">{batchSummary.failed}</p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <p className="text-xs font-bold uppercase text-slate-700">Outcome Distribution</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(batchSummary.outcomeCounts).map(([outcome, count], i) => (
                    <div key={i} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
                      <span className="font-semibold text-xs text-slate-800 uppercase">{outcome.replace(/_/g, ' ')}</span>
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                        {count} students ({batchSummary.totalStudents > 0 ? Math.round((count / batchSummary.totalStudents) * 100) : 0}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
