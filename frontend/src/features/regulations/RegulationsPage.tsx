import { useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  AlertCircle,
  Loader2,
  BookOpenCheck,
  GitBranch,
  FlaskConical,
  ArrowRight,
  Sparkles,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { useAuth } from '@/contexts/AuthContext'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField, { inputClassName } from '@/components/ui/FormField'
import ToggleSwitch from '@/components/ui/ToggleSwitch'
import * as regulationsApi from '@/api/regulations'
import * as rulesApi from '@/api/rules'
import * as programsApi from '@/api/programs'
import { ApiRequestError } from '@/api/client'
import RuleBuilderModal, { ConditionTreeBadges, ruleTypes } from './RuleBuilderModal'
import EmbeddedSimulator from './EmbeddedSimulator'
import type { RegulationWithRuleCount } from '@/api/regulations'
import type { Program, Rule } from '@/types'

const schema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters.'),
  code: z.string().min(3, 'Code is required.').toUpperCase(),
  programId: z.string().min(1, 'Select a program.'),
  effectiveDate: z.string().min(1, 'Effective date is required.'),
  description: z.string().min(10, 'Add at least a short description (10+ characters).'),
})

type FormValues = z.infer<typeof schema>

type StudioTab = 'catalog' | 'rules' | 'simulator'

export default function RegulationsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()
  const { user } = useAuth()
  const canManage = user?.role === 'super_admin' || user?.role === 'registrar'

  // Tab management (supports ?tab=rules and ?tab=simulator)
  const tabParam = searchParams.get('tab')
  const activeStudioTab: StudioTab =
    tabParam === 'rules' ? 'rules' : tabParam === 'simulator' ? 'simulator' : 'catalog'

  const [regulations, setRegulations] = useState<RegulationWithRuleCount[]>([])
  const [rules, setRules] = useState<Rule[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterProgram, setFilterProgram] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')

  // Global rules directory filters
  const [ruleSearch, setRuleSearch] = useState('')
  const [ruleRegulationFilter, setRuleRegulationFilter] = useState('all')
  const [ruleTypeFilter, setRuleTypeFilter] = useState('all')

  // Modals
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRegulation, setEditingRegulation] = useState<RegulationWithRuleCount | null>(null)
  const [deletingRegulation, setDeletingRegulation] = useState<RegulationWithRuleCount | null>(null)
  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<Rule | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  async function loadData() {
    setLoading(true)
    setLoadError('')
    try {
      const [regs, allRules, progs] = await Promise.all([
        regulationsApi.list(),
        rulesApi.list(),
        programsApi.list(),
      ])
      setRegulations(regs)
      setRules(allRules)
      setPrograms(progs)
    } catch (err) {
      setLoadError(err instanceof ApiRequestError ? err.message : 'Failed to load regulation studio data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  function switchTab(tab: StudioTab) {
    if (tab === 'catalog') setSearchParams({})
    else setSearchParams({ tab })
  }

  const filteredRegulations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return regulations.filter((reg) => {
      const matchesSearch =
        !q || reg.name.toLowerCase().includes(q) || reg.code.toLowerCase().includes(q)
      const matchesProgram = filterProgram === 'all' || reg.programId === filterProgram
      const matchesStatus = filterStatus === 'all' || reg.status === filterStatus
      return matchesSearch && matchesProgram && matchesStatus
    })
  }, [regulations, searchQuery, filterProgram, filterStatus])

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase()
    return rules.filter((r) => {
      const matchesSearch = !q || r.name.toLowerCase().includes(q) || r.outcome.toLowerCase().includes(q)
      const matchesRegulation = ruleRegulationFilter === 'all' || r.regulationId === ruleRegulationFilter
      const matchesType = ruleTypeFilter === 'all' || r.type === ruleTypeFilter
      return matchesSearch && matchesRegulation && matchesType
    })
  }, [rules, ruleSearch, ruleRegulationFilter, ruleTypeFilter])

  function programName(programId: string) {
    return programs.find((p) => p.id === programId)?.name ?? 'General Program'
  }

  function getRegulationName(regId: string) {
    return regulations.find((r) => r.id === regId)?.name ?? 'Regulation'
  }

  function openCreate() {
    setEditingRegulation(null)
    reset({ name: '', code: '', programId: programs[0]?.id ?? '', effectiveDate: '', description: '' })
    setModalOpen(true)
  }

  function openEdit(reg: RegulationWithRuleCount) {
    setEditingRegulation(reg)
    reset({
      name: reg.name,
      code: reg.code,
      programId: reg.programId,
      effectiveDate: reg.effectiveDate,
      description: reg.description,
    })
    setModalOpen(true)
  }

  async function toggleRule(rule: Rule) {
    try {
      const updated = await rulesApi.toggleActive(rule.id)
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      showToast(`${updated.name} ${updated.active ? 'activated' : 'deactivated'}.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to update rule.', 'error')
    }
  }

  async function onSubmit(values: FormValues) {
    try {
      if (editingRegulation) {
        const updated = await regulationsApi.update(editingRegulation.id, values)
        setRegulations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
        showToast(`${updated.name} updated.`)
      } else {
        const created = await regulationsApi.create(values)
        setRegulations((prev) => [created, ...prev])
        showToast(`${created.name} created as draft.`)
      }
      setModalOpen(false)
    } catch (err) {
      const formFields: (keyof FormValues)[] = ['name', 'code', 'programId', 'effectiveDate', 'description']
      if (err instanceof ApiRequestError && err.fieldErrors) {
        for (const [field, message] of Object.entries(err.fieldErrors)) {
          if (formFields.includes(field as keyof FormValues)) {
            setError(field as keyof FormValues, { message })
          }
        }
      } else {
        showToast(err instanceof ApiRequestError ? err.message : 'Something went wrong.', 'error')
      }
    }
  }

  async function confirmDelete() {
    if (!deletingRegulation) return
    try {
      await regulationsApi.remove(deletingRegulation.id)
      setRegulations((prev) => prev.filter((r) => r.id !== deletingRegulation.id))
      setRules((prev) => prev.filter((r) => r.regulationId !== deletingRegulation.id))
      showToast(`${deletingRegulation.name} deleted.`)
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Failed to delete regulation.', 'error')
    } finally {
      setDeletingRegulation(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-slate-400" size={28} />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-[1440px] px-5 pb-10 pt-8 sm:px-9 lg:px-12">
        <EmptyState
          icon={AlertCircle}
          title="Couldn't load Regulation Studio"
          description={loadError}
          action={{ label: 'Retry', onClick: loadData }}
        />
      </div>
    )
  }

  const publishedCount = regulations.filter((r) => r.status === 'published').length
  const draftCount = regulations.filter((r) => r.status === 'draft' || r.status === 'review').length
  const activeRulesCount = rules.filter((r) => r.active).length

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-9 lg:px-12">
      {/* Studio Header */}
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-100 text-indigo-700">
              <BookOpenCheck size={14} />
            </span>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-indigo-700">Unified Academic Engine</p>
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Regulation Studio
          </h1>
          <p className="mt-1.5 text-xs text-slate-600 sm:text-sm max-w-2xl">
            Author versioned academic regulations, craft deterministic rule logic, and simulate student eligibility in a single unified workspace.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-3">
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Plus size={15} /> New Regulation
            </button>
          </div>
        )}
      </div>

      {/* KPI Metrics Banner */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Regulations</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">{regulations.length}</p>
          <div className="mt-2 flex items-center gap-2 text-[11px] font-medium text-emerald-600">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span>{publishedCount} Active Published</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Rules Engine</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-indigo-700">{activeRulesCount}</p>
          <p className="mt-2 text-[11px] font-medium text-slate-500">Across {regulations.length} regulation catalogs</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Drafts &amp; In-Review</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-amber-600">{draftCount}</p>
          <p className="mt-2 text-[11px] font-medium text-slate-500">Pending approval sign-off</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Academic Programs</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">{programs.length}</p>
          <p className="mt-2 text-[11px] font-medium text-slate-500">Degrees covered by policies</p>
        </div>
      </div>

      {/* Main Studio Navigation Tabs */}
      <div className="mb-6 flex border-b border-slate-200">
        <button
          onClick={() => switchTab('catalog')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-xs sm:text-sm font-bold transition ${
            activeStudioTab === 'catalog'
              ? 'border-indigo-600 text-indigo-700 bg-indigo-50/20'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <BookOpenCheck size={16} />
          <span>Regulations Directory ({regulations.length})</span>
        </button>

        <button
          onClick={() => switchTab('rules')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-xs sm:text-sm font-bold transition ${
            activeStudioTab === 'rules'
              ? 'border-indigo-600 text-indigo-700 bg-indigo-50/20'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <GitBranch size={16} />
          <span>Global Rules Directory ({rules.length})</span>
        </button>

        <button
          onClick={() => switchTab('simulator')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-xs sm:text-sm font-bold transition ${
            activeStudioTab === 'simulator'
              ? 'border-indigo-600 text-indigo-700 bg-indigo-50/20'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <FlaskConical size={16} />
          <span>Simulator Sandbox</span>
        </button>
      </div>

      {/* TAB 1: REGULATIONS DIRECTORY */}
      {activeStudioTab === 'catalog' && (
        <div className="space-y-6">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search regulations by name or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${inputClassName} !pl-9 !text-xs`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterProgram}
                onChange={(e) => setFilterProgram(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none shadow-2xs"
              >
                <option value="all">All Programs</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none shadow-2xs"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="review">In Review</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          {/* Regulations Grid */}
          {filteredRegulations.length === 0 ? (
            <EmptyState
              icon={BookOpenCheck}
              title="No regulations match your filters"
              description="Adjust your search query or create a new academic regulation."
              action={canManage ? { label: 'New Regulation', onClick: openCreate } : undefined}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredRegulations.map((reg) => (
                <div
                  key={reg.id}
                  className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
                >
                  <div>
                    {/* Top Tag Bar */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="rounded-lg bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                        {reg.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          v{reg.version}
                        </span>
                        <StatusBadge status={reg.status} />
                      </div>
                    </div>

                    {/* Title & Program */}
                    <h3 className="font-display text-base font-bold text-slate-900 group-hover:text-indigo-600 transition">
                      <Link to={`/regulations/${reg.id}`}>{reg.name}</Link>
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-500 truncate" title={programName(reg.programId)}>
                      {programName(reg.programId)}
                    </p>

                    <p className="mt-2 line-clamp-2 text-xs text-slate-600">{reg.description}</p>
                  </div>

                  {/* Card Bottom Meta & Actions */}
                  <div className="mt-5 pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-3">
                      <span className="font-semibold text-slate-700">
                        ⚡ {reg.ruleCount ?? 0} Decision Rules
                      </span>
                      <span>Eff: {reg.effectiveDate}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/regulations/${reg.id}?tab=rules`}
                          className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition"
                        >
                          Rules ({reg.ruleCount ?? 0})
                        </Link>
                        <Link
                          to={`/regulations/${reg.id}?tab=simulator`}
                          className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 transition"
                        >
                          Simulate
                        </Link>
                      </div>

                      <div className="flex items-center gap-1">
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(reg)}
                              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Edit Regulation Info"
                            >
                              <Edit2 size={14} />
                            </button>
                            {reg.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => setDeletingRegulation(reg)}
                                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title="Delete Draft"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </>
                        )}
                        <Link
                          to={`/regulations/${reg.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 transition"
                        >
                          Studio <ArrowRight size={11} />
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: GLOBAL RULES DIRECTORY */}
      {activeStudioTab === 'rules' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search across all institution rules..."
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                className={`${inputClassName} !pl-9 !text-xs`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={ruleRegulationFilter}
                onChange={(e) => setRuleRegulationFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs outline-none"
              >
                <option value="all">All Regulations</option>
                {regulations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={ruleTypeFilter}
                onChange={(e) => setRuleTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs outline-none"
              >
                <option value="all">All Categories</option>
                {ruleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRule(null)
                    setRuleModalOpen(true)
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:from-indigo-700 hover:to-purple-700 hover:shadow-md"
                >
                  <Sparkles size={14} className="text-indigo-200 animate-pulse" /> Google Gemini AI Generator
                </button>
              )}
            </div>
          </div>

          {filteredRules.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No rules found"
              description="No rules match your search criteria across regulations."
            />
          ) : (
            <div className="space-y-3">
              {filteredRules.map((rule) => {
                const typeMeta = ruleTypes.find((t) => t.id === rule.type)
                return (
                  <div
                    key={rule.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-slate-300"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{rule.name}</span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                            typeMeta?.badgeColor || 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {typeMeta?.label || rule.type}
                        </span>
                        <Link
                          to={`/regulations/${rule.regulationId}?tab=rules`}
                          className="text-[11px] text-indigo-600 hover:underline font-medium"
                        >
                          ({getRegulationName(rule.regulationId)})
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <ConditionTreeBadges node={rule.conditionTree} />
                        <ArrowRight size={12} className="text-slate-400 mx-0.5" />
                        <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {rule.outcome}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <ToggleSwitch
                        checked={rule.active}
                        disabled={!canManage}
                        onChange={() => toggleRule(rule)}
                        label={rule.active ? 'Active' : 'Inactive'}
                      />
                      <Link
                        to={`/regulations/${rule.regulationId}?tab=rules`}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Edit in Workspace
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GLOBAL SIMULATOR SANDBOX */}
      {activeStudioTab === 'simulator' && (
        <div className="space-y-6">
          <EmbeddedSimulator hideRegulationPicker={false} />
        </div>
      )}

      {/* CREATE / EDIT REGULATION MODAL */}
      <Modal
        open={modalOpen}
        title={editingRegulation ? 'Edit Regulation Metadata' : 'Create Academic Regulation'}
        onClose={() => setModalOpen(false)}
        widthClassName="max-w-xl"
      >
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField label="Regulation Name" htmlFor="reg-name" error={errors.name?.message} required>
            <input
              id="reg-name"
              placeholder="e.g. B.Tech Computer Science Regulation 2024"
              className={inputClassName}
              {...register('name')}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField
              label="Regulation Code"
              htmlFor="reg-code"
              error={errors.code?.message}
              hint="Unique identifier, e.g. R24-CSE"
              required
            >
              <input
                id="reg-code"
                placeholder="R24-CSE"
                className={inputClassName}
                disabled={!!editingRegulation}
                {...register('code')}
              />
            </FormField>

            <FormField label="Target Program" htmlFor="reg-program" error={errors.programId?.message} required>
              <select id="reg-program" className={inputClassName} {...register('programId')}>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label="Effective Date" htmlFor="reg-effective" error={errors.effectiveDate?.message} required>
            <input id="reg-effective" type="date" className={inputClassName} {...register('effectiveDate')} />
          </FormField>

          <FormField label="Description &amp; Scope" htmlFor="reg-desc" error={errors.description?.message} required>
            <textarea
              id="reg-desc"
              rows={3}
              placeholder="Outline the scope, applicability, and academic goals of this regulation..."
              className={inputClassName}
              {...register('description')}
            />
          </FormField>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : editingRegulation ? 'Update Regulation' : 'Create Regulation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CONFIRM DELETE DIALOG */}
      <ConfirmDialog
        open={!!deletingRegulation}
        title="Delete Regulation"
        description={`Permanently remove "${deletingRegulation?.name}"? All associated rules will be erased.`}
        confirmLabel="Delete"
        danger={true}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingRegulation(null)}
      />

      {/* RULE BUILDER & GOOGLE GEMINI AI MODAL */}
      <RuleBuilderModal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        regulationId={ruleRegulationFilter !== 'all' ? ruleRegulationFilter : regulations[0]?.id || ''}
        regulations={regulations}
        ruleToEdit={editingRule}
        onSuccess={(savedRule, isEdit) => {
          if (isEdit) {
            setRules((prev) => prev.map((r) => (r.id === savedRule.id ? savedRule : r)))
          } else {
            setRules((prev) => [savedRule, ...prev])
          }
          loadData()
        }}
      />
    </div>
  )
}
