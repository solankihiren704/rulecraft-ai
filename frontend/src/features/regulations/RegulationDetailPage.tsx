import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Archive,
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Copy,
  Edit2,
  FileText,
  FlaskConical,
  GitBranch,
  GitCommitHorizontal,
  History,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { useAuth } from '@/contexts/AuthContext'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import EmptyState from '@/components/ui/EmptyState'
import ToggleSwitch from '@/components/ui/ToggleSwitch'
import { inputClassName } from '@/components/ui/FormField'
import * as regulationsApi from '@/api/regulations'
import * as rulesApi from '@/api/rules'
import * as programsApi from '@/api/programs'
import { ApiRequestError } from '@/api/client'
import RuleBuilderModal, { ConditionTreeBadges, ruleTypes } from './RuleBuilderModal'
import EmbeddedSimulator from './EmbeddedSimulator'
import type { RegulationWithRuleCount } from '@/api/regulations'
import type { Program, RegulationVersionDiff, Rule, RuleAuditEntry, RuleConflict } from '@/types'

const allTabs = ['Rules & Engine', 'Simulator & Test', 'Overview', 'Version history', 'Approval workflow', 'Rule activity'] as const
type Tab = (typeof allTabs)[number]

const REJECT_NOTE = 'Rejected — returned to draft for revisions.'

export default function RegulationDetailPage() {
  const { regulationId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()
  const { user } = useAuth()

  const canManage = user?.role === 'super_admin' || user?.role === 'registrar'
  const canApprove = user?.role === 'super_admin'
  const canReject = user?.role === 'super_admin' || user?.role === 'hod'
  const canViewRuleActivity = user?.role === 'super_admin' || user?.role === 'registrar' || user?.role === 'hod'
  const visibleTabs = canViewRuleActivity ? allTabs : allTabs.filter((t) => t !== 'Rule activity')

  const [regulation, setRegulation] = useState<RegulationWithRuleCount | null>(null)
  const [regulationRules, setRegulationRules] = useState<Rule[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionPending, setActionPending] = useState(false)

  // Initialize tab from URL query param if present
  const initialTabParam = searchParams.get('tab')
  const defaultTab: Tab =
    initialTabParam === 'simulator'
      ? 'Simulator & Test'
      : initialTabParam === 'overview'
      ? 'Overview'
      : 'Rules & Engine'

  const [activeTab, setActiveTab] = useState<Tab>(defaultTab)
  const [confirmAction, setConfirmAction] = useState<'reject' | 'archive' | null>(null)

  // Rule management state
  const [ruleSearch, setRuleSearch] = useState('')
  const [ruleTypeFilter, setRuleTypeFilter] = useState<string>('all')
  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<Rule | null>(null)
  const [deletingRule, setDeletingRule] = useState<Rule | null>(null)

  // Version diff & audits
  const [ruleAudit, setRuleAudit] = useState<RuleAuditEntry[] | null>(null)
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState('')

  const [checkingConflicts, setCheckingConflicts] = useState(false)
  const [conflictModalOpen, setConflictModalOpen] = useState(false)
  const [pendingConflicts, setPendingConflicts] = useState<RuleConflict[]>([])

  const [selectedVersionIds, setSelectedVersionIds] = useState<string[]>([])
  const [diffModalOpen, setDiffModalOpen] = useState(false)
  const [diffLoading, setDiffLoading] = useState(false)
  const [diffError, setDiffError] = useState('')
  const [versionDiff, setVersionDiff] = useState<RegulationVersionDiff | null>(null)

  async function loadData() {
    if (!regulationId) return
    setLoading(true)
    setLoadError('')
    setNotFound(false)
    try {
      const [reg, ruleRows, progs] = await Promise.all([
        regulationsApi.getById(regulationId),
        rulesApi.list({ regulationId }),
        programsApi.list(),
      ])
      setRegulation(reg)
      setRegulationRules(ruleRows)
      setPrograms(progs)
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        setNotFound(true)
      } else {
        setLoadError(err instanceof ApiRequestError ? err.message : 'Failed to load this regulation.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regulationId])

  useEffect(() => {
    if (activeTab !== 'Rule activity' || ruleAudit !== null || !regulationId) return
    setAuditLoading(true)
    setAuditError('')
    regulationsApi
      .getRuleAuditHistory(regulationId)
      .then(setRuleAudit)
      .catch((err) => setAuditError(err instanceof ApiRequestError ? err.message : 'Failed to load rule activity.'))
      .finally(() => setAuditLoading(false))
  }, [activeTab, ruleAudit, regulationId])

  function handleTabChange(tab: Tab) {
    setActiveTab(tab)
    if (tab === 'Rules & Engine') setSearchParams({ tab: 'rules' })
    else if (tab === 'Simulator & Test') setSearchParams({ tab: 'simulator' })
    else if (tab === 'Overview') setSearchParams({ tab: 'overview' })
    else setSearchParams({})
  }

  const programName = useMemo(
    () => programs.find((p) => p.id === regulation?.programId)?.name ?? 'Unknown program',
    [programs, regulation],
  )

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase()
    return regulationRules.filter((r) => {
      const matchesSearch = !q || r.name.toLowerCase().includes(q) || r.outcome.toLowerCase().includes(q)
      const matchesType = ruleTypeFilter === 'all' || r.type === ruleTypeFilter
      return matchesSearch && matchesType
    })
  }, [regulationRules, ruleSearch, ruleTypeFilter])

  async function toggleRuleActive(rule: Rule) {
    try {
      const updated = await rulesApi.toggleActive(rule.id)
      setRegulationRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      showToast(`${updated.name} ${updated.active ? 'activated' : 'deactivated'}.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to update rule.', 'error')
    }
  }

  async function confirmDeleteRule() {
    if (!deletingRule) return
    try {
      await rulesApi.remove(deletingRule.id)
      setRegulationRules((prev) => prev.filter((r) => r.id !== deletingRule.id))
      showToast(`Rule "${deletingRule.name}" deleted.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to delete rule.', 'error')
    } finally {
      setDeletingRule(null)
    }
  }

  async function runAction(action: () => Promise<RegulationWithRuleCount>, successMessage: string) {
    setActionPending(true)
    try {
      const updated = await action()
      setRegulation(updated)
      showToast(successMessage)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Action failed.', 'error')
    } finally {
      setActionPending(false)
    }
  }

  async function attemptPublish() {
    if (!regulation) return
    setCheckingConflicts(true)
    try {
      const conflicts = await regulationsApi.getConflicts(regulation.id)
      if (conflicts.length > 0) {
        setPendingConflicts(conflicts)
        setConflictModalOpen(true)
        return
      }
      await runAction(() => regulationsApi.approve(regulation.id), `${regulation.name} approved and published.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to check rule conflicts.', 'error')
    } finally {
      setCheckingConflicts(false)
    }
  }

  function publishDespiteConflicts() {
    if (!regulation) return
    setConflictModalOpen(false)
    runAction(() => regulationsApi.approve(regulation.id), `${regulation.name} approved and published (conflicts acknowledged).`)
  }

  function toggleVersionSelect(id: string) {
    setSelectedVersionIds((prev) => {
      if (prev.includes(id)) return prev.filter((v) => v !== id)
      if (prev.length >= 2) return [prev[1], id]
      return [...prev, id]
    })
  }

  async function compareVersions() {
    if (!regulation || selectedVersionIds.length !== 2) return
    const [idA, idB] = selectedVersionIds
    const indexA = regulation.versions.findIndex((v) => v.id === idA)
    const indexB = regulation.versions.findIndex((v) => v.id === idB)
    const [newer, older] = indexA <= indexB ? [regulation.versions[indexA], regulation.versions[indexB]] : [regulation.versions[indexB], regulation.versions[indexA]]
    setDiffLoading(true)
    setDiffError('')
    setVersionDiff(null)
    setDiffModalOpen(true)
    try {
      setVersionDiff(await regulationsApi.getVersionDiff(regulation.id, older.id, newer.id))
    } catch (err) {
      setDiffError(err instanceof ApiRequestError ? err.message : 'Failed to compare versions.')
    } finally {
      setDiffLoading(false)
    }
  }

  async function duplicateRegulation() {
    if (!regulation) return
    setActionPending(true)
    try {
      const copy = await regulationsApi.duplicate(regulation.id)
      showToast(`Duplicated as new draft "${copy.name}".`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to duplicate regulation.', 'error')
    } finally {
      setActionPending(false)
    }
  }

  if (notFound) return <Navigate to="/regulations" replace />

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-slate-400" size={28} />
      </div>
    )
  }

  if (loadError || !regulation) {
    return (
      <div className="mx-auto max-w-[1440px] px-5 pb-10 pt-8 sm:px-9 lg:px-12">
        <Link to="/regulations" className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft size={14} /> Back to Regulation Studio
        </Link>
        <EmptyState
          icon={AlertCircle}
          title="Couldn't load this regulation"
          description={loadError || 'Something went wrong.'}
          action={{ label: 'Retry', onClick: loadData }}
        />
      </div>
    )
  }

  const activeRulesCount = regulationRules.filter((r) => r.active).length

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-9 lg:px-12">
      {/* Navigation Breadcrumb */}
      <Link
        to="/regulations"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
      >
        <ArrowLeft size={14} /> Regulation Studio Directory
      </Link>

      {/* Regulation Workspace Header */}
      <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 font-mono text-xs font-bold text-indigo-700">
                {regulation.code}
              </span>
              <span className="rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700">
                v{regulation.version}
              </span>
              <StatusBadge status={regulation.status} />
              <span className="text-xs font-medium text-slate-500">· {programName}</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {regulation.name}
            </h1>
            <p className="max-w-3xl text-xs text-slate-600 sm:text-sm">
              {regulation.description}
            </p>
          </div>

          {/* Quick Lifecycle Action Controls */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {regulation.status === 'draft' && canManage && (
              <button
                disabled={actionPending}
                onClick={() => runAction(() => regulationsApi.submit(regulation.id), `${regulation.name} submitted for review.`)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send size={14} /> Submit for Review
              </button>
            )}
            {regulation.status === 'review' && canApprove && (
              <button
                disabled={actionPending || checkingConflicts}
                onClick={attemptPublish}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {actionPending || checkingConflicts ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                Approve &amp; Publish
              </button>
            )}
            {regulation.status === 'review' && canReject && (
              <button
                disabled={actionPending}
                onClick={() => setConfirmAction('reject')}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <XCircle size={14} /> Reject to Draft
              </button>
            )}
            {canManage && (
              <button
                disabled={actionPending}
                onClick={duplicateRegulation}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                title="Create a duplicate draft revision"
              >
                <Copy size={14} /> Duplicate Draft
              </button>
            )}
            {regulation.status !== 'archived' && canManage && (
              <button
                disabled={actionPending}
                onClick={() => setConfirmAction('archive')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-50"
              >
                <Archive size={14} /> Archive
              </button>
            )}
          </div>
        </div>

        {/* Quick Meta Stats Pill Bar */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-400 uppercase text-[10px] tracking-wider block">Decision Rules</span>
            <span className="font-bold text-slate-800 text-sm">{activeRulesCount} active / {regulationRules.length} total</span>
          </div>
          <div>
            <span className="font-semibold text-slate-400 uppercase text-[10px] tracking-wider block">Effective Date</span>
            <span className="font-bold text-slate-800 text-sm">{regulation.effectiveDate}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-400 uppercase text-[10px] tracking-wider block">Last Updated</span>
            <span className="font-bold text-slate-800 text-sm">{new Date(regulation.lastModified).toLocaleDateString()}</span>
          </div>
        </div>
      </div>

      {/* Primary Workspace Navigation Tabs */}
      <div className="mb-6 flex overflow-x-auto border-b border-slate-200 scrollbar-none">
        {visibleTabs.map((tab) => {
          const isActive = activeTab === tab
          return (
            <button
              key={tab}
              onClick={() => handleTabChange(tab)}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-5 py-3 text-xs sm:text-sm font-bold transition ${
                isActive
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/30'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
              }`}
            >
              {tab === 'Rules & Engine' && <GitBranch size={16} />}
              {tab === 'Simulator & Test' && <FlaskConical size={16} />}
              {tab === 'Overview' && <BookOpenCheck size={16} />}
              {tab === 'Version history' && <GitCommitHorizontal size={16} />}
              {tab === 'Approval workflow' && <ShieldCheck size={16} />}
              {tab === 'Rule activity' && <History size={16} />}

              <span>{tab}</span>

              {tab === 'Rules & Engine' && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                  {regulationRules.length}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* TAB 1: RULES & DECISION ENGINE */}
      {activeTab === 'Rules & Engine' && (
        <div className="space-y-5">
          {/* Rules Action & Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
                <input
                  type="text"
                  placeholder="Search rules by title or outcome..."
                  value={ruleSearch}
                  onChange={(e) => setRuleSearch(e.target.value)}
                  className={`${inputClassName} !pl-9 !text-xs`}
                />
              </div>

              <select
                value={ruleTypeFilter}
                onChange={(e) => setRuleTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs outline-none"
              >
                <option value="all">All Rule Categories</option>
                {ruleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRule(null)
                    setRuleModalOpen(true)
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-indigo-700 hover:to-purple-700 hover:shadow-md"
                >
                  <Sparkles size={14} className="text-indigo-200 animate-pulse" /> Google Gemini AI Generator
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRule(null)
                    setRuleModalOpen(true)
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
                >
                  <Plus size={15} /> Add Rule
                </button>
              </div>
            )}
          </div>

          {/* Rules List */}
          {filteredRules.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No rules found"
              description={
                ruleSearch || ruleTypeFilter !== 'all'
                  ? 'No rules match your search criteria.'
                  : 'This regulation does not have any rules configured yet. Create one to begin automating eligibility decisions.'
              }
              action={
                canManage
                  ? {
                      label: 'Add First Rule',
                      onClick: () => {
                        setEditingRule(null)
                        setRuleModalOpen(true)
                      },
                    }
                  : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredRules.map((rule) => {
                const typeMeta = ruleTypes.find((t) => t.id === rule.type)
                return (
                  <div
                    key={rule.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 hover:shadow-sm"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-sm font-bold text-slate-900">{rule.name}</h4>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              typeMeta?.badgeColor || 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {typeMeta?.label || rule.type}
                          </span>
                        </div>

                        {/* Condition tree badge display */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <ConditionTreeBadges node={rule.conditionTree} />
                          <ArrowRight size={13} className="text-slate-400 mx-1 shrink-0" />
                          <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-bold text-white">
                            {rule.outcome}
                          </span>
                        </div>
                      </div>

                      {/* Rule action controls */}
                      <div className="flex shrink-0 items-center gap-3 pt-2 sm:pt-0">
                        <ToggleSwitch
                          checked={rule.active}
                          disabled={!canManage}
                          onChange={() => toggleRuleActive(rule)}
                          label={rule.active ? 'Active' : 'Inactive'}
                          ariaLabel={`Toggle ${rule.name}`}
                        />
                        {canManage && (
                          <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRule(rule)
                                setRuleModalOpen(true)
                              }}
                              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700"
                              aria-label={`Edit ${rule.name}`}
                              title="Edit Rule"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRule(rule)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Delete ${rule.name}`}
                              title="Delete Rule"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EMBEDDED SIMULATOR & TESTBENCH */}
      {activeTab === 'Simulator & Test' && (
        <EmbeddedSimulator
          initialRegulationId={regulation.id}
          hideRegulationPicker={true}
          providedRules={regulationRules}
        />
      )}

      {/* TAB 3: OVERVIEW */}
      {activeTab === 'Overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Effective Date</p>
              <p className="mt-2 font-display text-xl font-bold text-slate-900">{regulation.effectiveDate}</p>
              <p className="mt-1 text-xs text-slate-500">Official enforcement calendar</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Academic Program</p>
              <p className="mt-2 font-display text-xl font-bold text-slate-900 truncate" title={programName}>
                {programName}
              </p>
              <p className="mt-1 text-xs text-slate-500">Target degree &amp; branch</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Active Rule Logic</p>
              <p className="mt-2 font-display text-xl font-bold text-indigo-700">
                {activeRulesCount} <span className="text-sm font-normal text-slate-500">/ {regulationRules.length} rules</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">Evaluated deterministically</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">Policy Specification &amp; Description</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{regulation.description}</p>
          </div>
        </div>
      )}

      {/* TAB 4: VERSION HISTORY */}
      {activeTab === 'Version history' && (
        <div className="space-y-4">
          {regulation.versions.length >= 2 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-700">
                {selectedVersionIds.length === 0 ? 'Select two versions to compare diff' : `${selectedVersionIds.length} of 2 versions selected`}
              </span>
              <button
                onClick={compareVersions}
                disabled={selectedVersionIds.length !== 2}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-40"
              >
                Compare Selected Versions
              </button>
            </div>
          )}

          <div className="space-y-3">
            {regulation.versions.map((v) => (
              <div
                key={v.id}
                className={`flex gap-4 rounded-2xl border p-5 transition ${
                  selectedVersionIds.includes(v.id) ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 bg-white'
                }`}
              >
                {regulation.versions.length >= 2 && (
                  <input
                    type="checkbox"
                    checked={selectedVersionIds.includes(v.id)}
                    onChange={() => toggleVersionSelect(v.id)}
                    aria-label={`Select version ${v.version} for comparison`}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600"
                  />
                )}
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <GitCommitHorizontal size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">v{v.version}</p>
                    <span className="text-xs text-slate-400">· {v.changedAt}</span>
                    {!v.hasSnapshot && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                        No snapshot
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{v.changeSummary}</p>
                  <p className="mt-1 text-[11px] text-slate-400">Author: {v.changedBy}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: APPROVAL WORKFLOW */}
      {activeTab === 'Approval workflow' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h4 className="font-display text-sm font-bold text-slate-900 mb-3 border-b border-slate-100 pb-2">
              Governance &amp; Sign-off Trail
            </h4>
            {regulation.approvalHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No sign-off steps recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {regulation.approvalHistory.map((step, index) => (
                  <div key={index} className="flex gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        step.step === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {step.step === 'rejected' ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
                    </div>
                    <div>
                      <p className="text-sm font-bold capitalize text-slate-900">{step.step.replace('_', ' ')}</p>
                      <p className="mt-0.5 text-xs text-slate-600">by {step.by} · {new Date(step.at).toLocaleString()}</p>
                      {step.note && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <FileText size={13} /> {step.note}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: RULE AUDIT ACTIVITY */}
      {activeTab === 'Rule activity' && (
        <div className="space-y-4">
          {auditLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-slate-400" size={24} />
            </div>
          ) : auditError ? (
            <EmptyState
              icon={AlertCircle}
              title="Couldn't load rule activity"
              description={auditError}
              action={{ label: 'Retry', onClick: () => setRuleAudit(null) }}
            />
          ) : !ruleAudit || ruleAudit.length === 0 ? (
            <EmptyState
              icon={History}
              title="No rule modification activity yet"
              description="Actions like creating, editing, activating, or deleting rules in this regulation are audited and logged here."
            />
          ) : (
            <div className="space-y-3">
              {ruleAudit.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 capitalize">{entry.action.replace('rule.', '')}</span>
                    <span className="text-[11px] text-slate-400">{new Date(entry.at).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">Rule: {entry.ruleName}</p>
                  <p className="mt-1 text-[11px] text-slate-400">By: {entry.byName}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* RULE BUILDER MODAL */}
      <RuleBuilderModal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        regulationId={regulation.id}
        ruleToEdit={editingRule}
        onSuccess={(savedRule, isEdit) => {
          if (isEdit) {
            setRegulationRules((prev) => prev.map((r) => (r.id === savedRule.id ? savedRule : r)))
          } else {
            setRegulationRules((prev) => [savedRule, ...prev])
          }
        }}
      />

      {/* CONFIRM DELETE RULE DIALOG */}
      <ConfirmDialog
        open={!!deletingRule}
        title="Delete Rule"
        description={`Are you sure you want to permanently delete rule "${deletingRule?.name}"?`}
        confirmLabel="Delete Rule"
        danger={true}
        onConfirm={confirmDeleteRule}
        onCancel={() => setDeletingRule(null)}
      />

      {/* CONFIRM REJECT REGULATION DIALOG */}
      <ConfirmDialog
        open={confirmAction === 'reject'}
        title="Reject Regulation"
        description="Return this regulation to draft status for revisions?"
        confirmLabel="Reject"
        danger={true}
        onConfirm={() => {
          setConfirmAction(null)
          runAction(() => regulationsApi.reject(regulation.id, REJECT_NOTE), 'Regulation rejected and returned to draft.')
        }}
        onCancel={() => setConfirmAction(null)}
      />

      {/* CONFIRM ARCHIVE REGULATION DIALOG */}
      <ConfirmDialog
        open={confirmAction === 'archive'}
        title="Archive Regulation"
        description="Archiving will deactivate this regulation from future automated evaluations."
        confirmLabel="Archive"
        danger={true}
        onConfirm={() => {
          setConfirmAction(null)
          runAction(() => regulationsApi.archive(regulation.id), 'Regulation archived.')
        }}
        onCancel={() => setConfirmAction(null)}
      />

      {/* CONFLICT WARNING MODAL */}
      <Modal
        open={conflictModalOpen}
        title="Rule Conflicts Detected"
        onClose={() => setConflictModalOpen(false)}
        widthClassName="max-w-xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            The conflict detector found contradictory rules in this regulation. Publishing contradictory rules may result in
            indeterminate student eligibility outcomes.
          </p>
          <div className="max-h-60 overflow-y-auto space-y-2">
            {pendingConflicts.map((c, i) => (
              <div key={i} className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                <p className="font-bold">{c.ruleAName} vs {c.ruleBName}</p>
                <p className="mt-1 text-slate-600">{c.description}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setConflictModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={publishDespiteConflicts}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Acknowledge &amp; Publish Anyway
            </button>
          </div>
        </div>
      </Modal>

      {/* VERSION DIFF MODAL */}
      <Modal
        open={diffModalOpen}
        title="Version Diff Comparison"
        onClose={() => setDiffModalOpen(false)}
        widthClassName="max-w-2xl"
      >
        {diffLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="animate-spin text-slate-400" size={24} />
          </div>
        ) : diffError ? (
          <div className="text-center py-6 text-xs text-rose-600">{diffError}</div>
        ) : !versionDiff ? null : (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="font-bold text-slate-800">
                v{versionDiff.versionA.version} $\rightarrow$ v{versionDiff.versionB.version}
              </span>
              <span className="text-slate-500">{versionDiff.versionB.changedAt}</span>
            </div>
            {versionDiff.metadataChanges && versionDiff.metadataChanges.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">Metadata Changes</p>
                {versionDiff.metadataChanges.map((m, i) => (
                  <div key={i} className="text-slate-600">
                    <strong>{m.field}</strong>: {m.from} $\rightarrow$ {m.to}
                  </div>
                ))}
              </div>
            )}
            {versionDiff.rulesAdded && versionDiff.rulesAdded.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold uppercase tracking-wider text-emerald-600 text-[10px]">Rules Added</p>
                {versionDiff.rulesAdded.map((r, i) => (
                  <div key={i} className="text-emerald-700 font-medium">+ {r.name} ({r.outcome})</div>
                ))}
              </div>
            )}
            {versionDiff.rulesRemoved && versionDiff.rulesRemoved.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold uppercase tracking-wider text-rose-600 text-[10px]">Rules Removed</p>
                {versionDiff.rulesRemoved.map((r, i) => (
                  <div key={i} className="text-rose-700 font-medium">- {r.name}</div>
                ))}
              </div>
            )}
            {versionDiff.rulesChanged && versionDiff.rulesChanged.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold uppercase tracking-wider text-indigo-600 text-[10px]">Rules Modified</p>
                {versionDiff.rulesChanged.map((r, i) => (
                  <div key={i} className="text-slate-700">
                    <span className="font-semibold">{r.name}</span>: {r.changes.join(', ')}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
