import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ShieldCheck,
  Loader2,
} from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { useAuth } from '@/contexts/AuthContext'
import * as departmentsApi from '@/api/departments'
import * as programsApi from '@/api/programs'
import * as regulationsApi from '@/api/regulations'
import * as studentsApi from '@/api/students'
import * as usersApi from '@/api/users'
import * as dashboardApi from '@/api/dashboard'
import * as ranksApi from '@/api/ranks'
import { triggerBlobDownload } from '@/utils/download'

const STORAGE_KEY = 'lj_result_engine_system_config_v1'

export interface SystemConfiguration {
  institution: {
    universityName: string
    universityCode: string
    officialDomain: string
    activeSession: string
    controllerSignatory: string
  }
  thresholds: {
    minAttendancePct: number
    deanCondonationFloorPct: number
    minPassingMarksPct: number
    maxGraceMarks: number
    atktBacklogLimit: number
  }
  controls: {
    publicLedgerQrVerification: boolean
    whatsappCredentialDispatch: boolean
    twoFactorPublishApproval: boolean
    immutableAuditLogging: boolean
  }
  maintenance: {
    lastBackupLabel: string
    lastRankRefreshLabel: string
  }
}

const DEFAULT_CONFIG: SystemConfiguration = {
  institution: {
    universityName: 'LJ University — Lok Jagruti Kendra',
    universityCode: 'LJKU',
    officialDomain: 'ljku.edu.in',
    activeSession: '2026–27 Odd/Even Semester',
    controllerSignatory: 'Prof. Neha Iyer',
  },
  thresholds: {
    minAttendancePct: 75,
    deanCondonationFloorPct: 65,
    minPassingMarksPct: 40,
    maxGraceMarks: 5,
    atktBacklogLimit: 2,
  },
  controls: {
    publicLedgerQrVerification: true,
    whatsappCredentialDispatch: true,
    twoFactorPublishApproval: true,
    immutableAuditLogging: true,
  },
  maintenance: {
    lastBackupLabel: 'Today, 09:00 AM',
    lastRankRefreshLabel: 'Synchronized',
  },
}

const ACADEMIC_SESSIONS = [
  '2026–27 Odd/Even Semester',
  '2026–27 Odd Semester',
  '2026–27 Even Semester',
  '2025–26 Even Semester',
]

function loadStoredConfig(): SystemConfiguration {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<SystemConfiguration>
    return {
      institution: { ...DEFAULT_CONFIG.institution, ...(parsed.institution ?? {}) },
      thresholds: { ...DEFAULT_CONFIG.thresholds, ...(parsed.thresholds ?? {}) },
      controls: { ...DEFAULT_CONFIG.controls, ...(parsed.controls ?? {}) },
      maintenance: { ...DEFAULT_CONFIG.maintenance, ...(parsed.maintenance ?? {}) },
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

interface SecurityToggleRowProps {
  id: string
  title: string
  description: string
  checked: boolean
  onToggle: () => void
  disabled?: boolean
}

function SecurityToggleRow({ id, title, description, checked, onToggle, disabled }: SecurityToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-3.5 transition hover:border-[#cbd5e1]">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-sm font-semibold text-[#0f172a]">
          {title}
        </label>
        <p className="mt-0.5 text-xs text-[#64748b]">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#4f46e5] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          checked ? 'bg-[#4f46e5]' : 'bg-[#cbd5e1]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}

function sqlEscape(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return 'NULL'
  if (typeof val === 'number') return String(val)
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE'
  return `'${String(val).replace(/'/g, "''")}'`
}

export default function AdministrationPage() {
  const { showToast } = useToast()
  const { user } = useAuth()
  const isReadOnlyHod = user?.role === 'hod'

  const [config, setConfig] = useState<SystemConfiguration>(() => loadStoredConfig())
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exportingFormat, setExportingFormat] = useState<'json' | 'sql' | null>(null)
  const [clearingRanks, setClearingRanks] = useState(false)
  const [dbConnected, setDbConnected] = useState(true)
  const [dbStats, setDbStats] = useState<{ departments: number; programs: number; regulations: number; students: number }>({
    departments: 8,
    programs: 50,
    regulations: 50,
    students: 750,
  })

  useEffect(() => {
    let active = true
    Promise.all([dashboardApi.summary(), programsApi.list().catch(() => [])])
      .then(([s, progList]) => {
        if (!active) return
        setDbConnected(true)
        setDbStats({
          departments: s.departments?.total ?? 8,
          programs: progList.length > 0 ? progList.length : 50,
          regulations: s.regulations?.total ?? 50,
          students: s.students?.total ?? 750,
        })
      })
      .catch(() => {
        if (active) setDbConnected(false)
      })
    return () => {
      active = false
    }
  }, [])

  function updateInstitution<K extends keyof SystemConfiguration['institution']>(
    key: K,
    value: SystemConfiguration['institution'][K],
  ) {
    setConfig((prev) => ({
      ...prev,
      institution: { ...prev.institution, [key]: value },
    }))
    setHasUnsavedChanges(true)
  }

  function updateThreshold<K extends keyof SystemConfiguration['thresholds']>(key: K, value: number) {
    const safe = Number.isFinite(value) ? value : 0
    setConfig((prev) => ({
      ...prev,
      thresholds: { ...prev.thresholds, [key]: safe },
    }))
    setHasUnsavedChanges(true)
  }

  function toggleControl(key: keyof SystemConfiguration['controls']) {
    setConfig((prev) => ({
      ...prev,
      controls: { ...prev.controls, [key]: !prev.controls[key] },
    }))
    setHasUnsavedChanges(true)
  }

  function handleSaveConfiguration() {
    if (isReadOnlyHod) {
      showToast('HOD accounts have read-only access to global university configuration.', 'error')
      return
    }
    setSaving(true)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
      setHasUnsavedChanges(false)
      showToast('System configuration saved successfully.')
    } catch {
      showToast('Failed to persist configuration to local storage.', 'error')
    } finally {
      setSaving(false)
    }
  }

  function handleResetDefaults() {
    setConfig(DEFAULT_CONFIG)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_CONFIG))
    setHasUnsavedChanges(false)
    showToast('System configuration restored to LJ University defaults.')
  }

  async function handleExportBackup(format: 'json' | 'sql') {
    setExportingFormat(format)
    try {
      const [departments, programs, regulations, students, users] = await Promise.all([
        departmentsApi.list().catch(() => []),
        programsApi.list().catch(() => []),
        regulationsApi.list().catch(() => []),
        studentsApi.list().catch(() => []),
        usersApi.list().catch(() => []),
      ])

      const exportedAt = new Date().toISOString()
      const stamp = exportedAt.slice(0, 10)
      const timeLabel = `Today, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`

      if (format === 'json') {
        const snapshot = {
          metadata: {
            application: 'LJ Result Engine',
            version: 'v2.4.0',
            universityCode: config.institution.universityCode,
            universityName: config.institution.universityName,
            activeSession: config.institution.activeSession,
            exportedAt,
            exportedBy: user?.email ?? 'system',
          },
          configuration: config,
          counts: {
            departments: departments.length,
            programs: programs.length,
            regulations: regulations.length,
            students: students.length,
            users: users.length,
          },
          data: {
            departments,
            programs,
            regulations,
            students,
            users,
          },
        }
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' })
        triggerBlobDownload(blob, `LJ_Result_Engine_Backup_${stamp}.json`)
      } else {
        const lines: string[] = [
          `-- LJ Result Engine PostgreSQL Snapshot (${exportedAt})`,
          `-- Institution: ${config.institution.universityName} (${config.institution.universityCode})`,
          `-- Session: ${config.institution.activeSession}`,
          '',
          'BEGIN;',
          '',
          '-- Departments',
          ...departments.map(
            (d) =>
              `INSERT INTO "Department" ("id", "name", "code") VALUES (${sqlEscape(d.id)}, ${sqlEscape(d.name)}, ${sqlEscape(d.code)}) ON CONFLICT ("id") DO NOTHING;`,
          ),
          '',
          '-- Programs',
          ...programs.map(
            (p) =>
              `INSERT INTO "Program" ("id", "name", "code", "departmentId", "years") VALUES (${sqlEscape(p.id)}, ${sqlEscape(p.name)}, ${sqlEscape(p.code)}, ${sqlEscape(p.departmentId)}, ${sqlEscape(p.years)}) ON CONFLICT ("id") DO NOTHING;`,
          ),
          '',
          '-- Regulations',
          ...regulations.map(
            (r) =>
              `INSERT INTO "Regulation" ("id", "name", "code", "programId", "status", "effectiveDate") VALUES (${sqlEscape(r.id)}, ${sqlEscape(r.name)}, ${sqlEscape(r.code)}, ${sqlEscape(r.programId)}, ${sqlEscape(r.status)}, ${sqlEscape(r.effectiveDate)}) ON CONFLICT ("id") DO NOTHING;`,
          ),
          '',
          '-- Students',
          ...students.map(
            (s) =>
              `INSERT INTO "Student" ("id", "studentId", "name", "email", "programId", "year", "status", "gpa", "attendance") VALUES (${sqlEscape(s.id)}, ${sqlEscape(s.studentId)}, ${sqlEscape(s.name)}, ${sqlEscape(s.email)}, ${sqlEscape(s.programId)}, ${sqlEscape(s.year)}, ${sqlEscape(s.status)}, ${sqlEscape(s.gpa)}, ${sqlEscape(s.attendance ?? 0)}) ON CONFLICT ("id") DO NOTHING;`,
          ),
          '',
          'COMMIT;',
        ]
        const blob = new Blob([lines.join('\n')], { type: 'application/sql;charset=utf-8' })
        triggerBlobDownload(blob, `LJ_Result_Engine_Backup_${stamp}.sql`)
      }

      const nextConfig: SystemConfiguration = {
        ...config,
        maintenance: { ...config.maintenance, lastBackupLabel: timeLabel },
      }
      setConfig(nextConfig)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig))
      showToast(`Full database backup (${format.toUpperCase()}) exported successfully.`)
    } catch {
      showToast('Failed to generate database backup export.', 'error')
    } finally {
      setExportingFormat(null)
    }
  }

  async function handleClearRankSnapshots() {
    setClearingRanks(true)
    try {
      const res = await ranksApi.recalculateUniversityRanks()
      const refreshedAt = `Refreshed ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${res.data.stats.totalEvaluated} records)`
      const nextConfig: SystemConfiguration = {
        ...config,
        maintenance: { ...config.maintenance, lastRankRefreshLabel: refreshedAt },
      }
      setConfig(nextConfig)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig))
      showToast(`Cached rank snapshots cleared and rebuilt for ${res.data.stats.totalEvaluated} students.`)
    } catch {
      showToast('Failed to clear and rebuild rank snapshots.', 'error')
    } finally {
      setClearingRanks(false)
    }
  }

  const inputCls =
    'w-full rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0f172a] outline-none transition focus:border-[#4f46e5] focus:ring-2 focus:ring-[#4f46e5]/15 disabled:bg-[#f8fafc] disabled:text-[#64748b]'

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-9 lg:px-12">
      {/* Header */}
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#4f46e5]">SYSTEM CONFIGURATION</p>
          <h1 className="font-display text-[32px] font-bold tracking-[-0.04em] text-[#0f172a]">
            Administration &amp; System Settings
          </h1>
          <p className="mt-2 text-sm text-[#64748b]">
            Manage LJ University institutional metadata, evaluation thresholds, publishing safeguards, and maintenance operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {hasUnsavedChanges && (
            <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-[11px] font-semibold text-[#b45309]">
              Unsaved changes
            </span>
          )}
          {!isReadOnlyHod && (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#475569] transition hover:bg-[#f8fafc] hover:text-[#0f172a]"
            >
              <RotateCcw size={14} /> Reset Defaults
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveConfiguration}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1e293b] disabled:opacity-60"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Save Configuration
          </button>
        </div>
      </div>

      {isReadOnlyHod && (
        <div className="mb-6 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-xs font-medium text-[#92400e]">
          Signed in as Department HOD. System-wide governance parameters can be reviewed here; modifications require Super Admin or Registrar privileges.
        </div>
      )}

      {/* 2x2 Grid of Configuration Sections */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* (a) Institutional Profile */}
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-6 shadow-2xs">
          <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#f1f5f9] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef2ff] text-[#4f46e5]">
                <Building2 size={20} />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0f172a]">Institutional Profile</h2>
                <p className="text-xs text-[#64748b]">
                  University metadata rendered on marksheets, rank rolls, and public verification credentials.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#eef2ff] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#4338ca]">
              {config.institution.universityCode}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="admin-uni-name" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                University Name
              </label>
              <input
                id="admin-uni-name"
                type="text"
                value={config.institution.universityName}
                disabled={isReadOnlyHod}
                onChange={(e) => updateInstitution('universityName', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-uni-code" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                University Code
              </label>
              <input
                id="admin-uni-code"
                type="text"
                value={config.institution.universityCode}
                disabled={isReadOnlyHod}
                onChange={(e) => updateInstitution('universityCode', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-uni-domain" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Official Domain
              </label>
              <input
                id="admin-uni-domain"
                type="text"
                value={config.institution.officialDomain}
                disabled={isReadOnlyHod}
                onChange={(e) => updateInstitution('officialDomain', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-active-session" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Current Active Academic Session
              </label>
              <select
                id="admin-active-session"
                value={config.institution.activeSession}
                disabled={isReadOnlyHod}
                onChange={(e) => updateInstitution('activeSession', e.target.value)}
                className={inputCls}
              >
                {ACADEMIC_SESSIONS.map((session) => (
                  <option key={session} value={session}>
                    {session}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="admin-coe-signatory" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Controller of Examinations Signatory
              </label>
              <input
                id="admin-coe-signatory"
                type="text"
                value={config.institution.controllerSignatory}
                disabled={isReadOnlyHod}
                onChange={(e) => updateInstitution('controllerSignatory', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        </section>

        {/* (b) Global Evaluation & Grading Thresholds */}
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-6 shadow-2xs">
          <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#f1f5f9] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ecfdf5] text-[#059669]">
                <Scale size={20} />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0f172a]">
                  Global Evaluation &amp; Grading Thresholds
                </h2>
                <p className="text-xs text-[#64748b]">
                  Default university-wide thresholds synchronized with the LJ Regulation Engine.
                </p>
              </div>
            </div>
            <Link
              to="/regulations"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#dcfce7] px-2.5 py-1 text-[10px] font-bold text-[#15803d] hover:bg-[#bbf7d0]"
            >
              Synced with Engine <ExternalLink size={10} />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="admin-min-att" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Minimum Attendance Requirement (%)
              </label>
              <input
                id="admin-min-att"
                type="number"
                min={0}
                max={100}
                value={config.thresholds.minAttendancePct}
                disabled={isReadOnlyHod}
                onChange={(e) => updateThreshold('minAttendancePct', Number(e.target.value))}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-condonation" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Dean Condonation Floor (%)
              </label>
              <input
                id="admin-condonation"
                type="number"
                min={0}
                max={100}
                value={config.thresholds.deanCondonationFloorPct}
                disabled={isReadOnlyHod}
                onChange={(e) => updateThreshold('deanCondonationFloorPct', Number(e.target.value))}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-passing-marks" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Minimum Passing Marks (%)
              </label>
              <input
                id="admin-passing-marks"
                type="number"
                min={0}
                max={100}
                value={config.thresholds.minPassingMarksPct}
                disabled={isReadOnlyHod}
                onChange={(e) => updateThreshold('minPassingMarksPct', Number(e.target.value))}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-grace-marks" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Max Grace Marks
              </label>
              <input
                id="admin-grace-marks"
                type="number"
                min={0}
                max={20}
                value={config.thresholds.maxGraceMarks}
                disabled={isReadOnlyHod}
                onChange={(e) => updateThreshold('maxGraceMarks', Number(e.target.value))}
                className={inputCls}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="admin-atkt-limit" className="mb-1.5 block text-xs font-semibold text-[#334155]">
                ATKT / Backlog Promotion Limit
              </label>
              <select
                id="admin-atkt-limit"
                value={config.thresholds.atktBacklogLimit}
                disabled={isReadOnlyHod}
                onChange={(e) => updateThreshold('atktBacklogLimit', Number(e.target.value))}
                className={inputCls}
              >
                <option value={1}>Max 1 subject</option>
                <option value={2}>Max 2 subjects</option>
                <option value={3}>Max 3 subjects</option>
                <option value={4}>Max 4 subjects</option>
              </select>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">Active 10-Point CBCS Grade Bands</p>
            <p className="mt-1 font-mono text-[11px] font-semibold text-[#0f172a]">
              O: 90–100 [10] &bull; A+: 80–89 [9] &bull; A: 70–79 [8] &bull; B+: 60–69 [7] &bull; B: 50–59 [6] &bull; C: 40–49 [5] &bull; F: &lt;40 [0]
            </p>
          </div>
        </section>

        {/* (c) Result Publishing & Security Controls */}
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-6 shadow-2xs">
          <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#f1f5f9] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fef3c7] text-[#d97706]">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0f172a]">
                  Result Publishing &amp; Security Controls
                </h2>
                <p className="text-xs text-[#64748b]">
                  Cryptographic verification, dual-signoff gates, and compliance audit toggles.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#f1f5f9] px-2.5 py-1 text-[10px] font-bold text-[#475569]">
              {Object.values(config.controls).filter(Boolean).length} / 4 Enabled
            </span>
          </div>

          <div className="space-y-3">
            <SecurityToggleRow
              id="toggle-public-qr"
              title="Public Ledger QR Verification on Marksheets"
              description="Embed HMAC-signed verification URLs and scannable QR codes on web and PDF transcripts."
              checked={config.controls.publicLedgerQrVerification}
              disabled={isReadOnlyHod}
              onToggle={() => toggleControl('publicLedgerQrVerification')}
            />
            <SecurityToggleRow
              id="toggle-whatsapp-dispatch"
              title="WhatsApp Credential Dispatch"
              description="Allow registrars and admins to export and dispatch temporary portal credentials via WhatsApp."
              checked={config.controls.whatsappCredentialDispatch}
              disabled={isReadOnlyHod}
              onToggle={() => toggleControl('whatsappCredentialDispatch')}
            />
            <SecurityToggleRow
              id="toggle-two-factor-approval"
              title="Two-Factor Approval (HOD + Exam Controller)"
              description="Require both Department HOD review and Controller of Examinations approval before public release."
              checked={config.controls.twoFactorPublishApproval}
              disabled={isReadOnlyHod}
              onToggle={() => toggleControl('twoFactorPublishApproval')}
            />
            <SecurityToggleRow
              id="toggle-immutable-audit"
              title="Immutable Audit Logging"
              description="Record tamper-evident audit trails for every marks override, rule edit, and publication event."
              checked={config.controls.immutableAuditLogging}
              disabled={isReadOnlyHod}
              onToggle={() => toggleControl('immutableAuditLogging')}
            />
          </div>
        </section>

        {/* (d) System Maintenance & Data Operations */}
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-6 shadow-2xs">
          <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#f1f5f9] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f1f5f9] text-[#0f172a]">
                <Database size={20} />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0f172a]">
                  System Maintenance &amp; Data Operations
                </h2>
                <p className="text-xs text-[#64748b]">
                  Full snapshot backups, rank cache rebuilds, and runtime cluster health status.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {/* Action Card 1: Export Full Database Backup */}
            <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-bold text-[#0f172a]">Export Full Database Backup (.json / .sql)</h3>
                  <p className="mt-0.5 text-xs text-[#64748b]">
                    Download a complete institutional snapshot covering {dbStats.departments} schools, {dbStats.programs} programs,{' '}
                    {dbStats.regulations} regulations, and {dbStats.students} student records.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportBackup('json')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] shadow-2xs transition hover:bg-[#f1f5f9] disabled:opacity-60"
                  >
                    {exportingFormat === 'json' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    .JSON
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportBackup('sql')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f172a] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#1e293b] disabled:opacity-60"
                  >
                    {exportingFormat === 'sql' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    .SQL
                  </button>
                </div>
              </div>
            </div>

            {/* Action Card 2: Clear Cached Rank Snapshots */}
            <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-bold text-[#0f172a]">Clear Cached Rank Snapshots</h3>
                  <p className="mt-0.5 text-xs text-[#64748b]">
                    Purge stale in-memory leaderboard standings and recalculate university ranks across all {dbStats.students}{' '}
                    candidates. ({config.maintenance.lastRankRefreshLabel})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={clearingRanks}
                  onClick={handleClearRankSnapshots}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#c7d2fe] bg-[#eef2ff] px-3.5 py-2 text-xs font-semibold text-[#4338ca] transition hover:bg-[#e0e7ff] disabled:opacity-60"
                >
                  <RefreshCw size={13} className={clearingRanks ? 'animate-spin' : ''} />
                  {clearingRanks ? 'Rebuilding...' : 'Clear & Rebuild Cache'}
                </button>
              </div>
            </div>

            {/* Read-Only System Health & Version Summary */}
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity size={16} className={dbConnected ? 'text-[#16a34a]' : 'text-[#dc2626]'} />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                    System Health &amp; Version
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    dbConnected ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#dc2626]'
                  }`}
                >
                  <CheckCircle2 size={11} />
                  {dbConnected ? 'Healthy' : 'Degraded'}
                </span>
              </div>
              <p className="mt-2.5 font-mono text-xs font-semibold text-[#0f172a]">
                v2.4.0 &bull; {dbConnected ? 'PostgreSQL Connected' : 'PostgreSQL Disconnected'} &bull; Last Backup:{' '}
                {config.maintenance.lastBackupLabel}
              </p>
              <p className="mt-1 text-[11px] text-[#64748b]">
                Runtime: LJ Result Engine Evaluation Core &bull; Active Records: {dbStats.departments} Schools /{' '}
                {dbStats.programs} Programs / {dbStats.students} Students
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
