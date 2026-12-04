import { useState } from 'react'
import {
  FileCheck,
  Send,
  CheckCircle,
  Globe,
  RotateCcw,
  History,
  Loader2,
  ChevronDown,
  Clock,
  ShieldAlert,
  BellRing,
  Bell,
  FileSpreadsheet,
  MoreHorizontal,
  Sparkles,
  CheckCheck,
} from 'lucide-react'
import type { ResultWorkflowRecord, ResultWorkflowStatus } from '@/api/students'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import Modal from '@/components/ui/Modal'
import * as studentsApi from '@/api/students'

interface WorkflowActionBarProps {
  workflow: ResultWorkflowRecord | null
  onWorkflowUpdated: (updated: ResultWorkflowRecord) => void
  onExportConvocationClearance?: () => void
}

const statusConfig: Record<
  ResultWorkflowStatus,
  { label: string; bg: string; text: string; border: string; icon: typeof FileCheck }
> = {
  draft: {
    label: 'DRAFT MARKS ENTRY',
    bg: 'bg-[#f1f5f9]',
    text: 'text-[#475569]',
    border: 'border-[#cbd5e1]',
    icon: FileCheck,
  },
  under_review: {
    label: 'UNDER HOD MODERATION',
    bg: 'bg-[#fef3c7]',
    text: 'text-[#b45309]',
    border: 'border-[#fde68a]',
    icon: Clock,
  },
  approved: {
    label: 'APPROVED BY HOD',
    bg: 'bg-[#e0e7ff]',
    text: 'text-[#4338ca]',
    border: 'border-[#c7d2fe]',
    icon: CheckCircle,
  },
  published: {
    label: 'OFFICIALLY PUBLISHED',
    bg: 'bg-[#dcfce7]',
    text: 'text-[#15803d]',
    border: 'border-[#bbf7d0]',
    icon: Globe,
  },
}

export default function WorkflowActionBar({ workflow, onWorkflowUpdated, onExportConvocationClearance }: WorkflowActionBarProps) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [loading, setLoading] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false)
  const [notifyModalOpen, setNotifyModalOpen] = useState(false)
  const [isPublishingAndNotifying, setIsPublishingAndNotifying] = useState(false)
  const [customNotes, setCustomNotes] = useState('')

  if (!workflow || !user || user.role === 'student') {
    return null
  }

  const cfg = statusConfig[workflow.status] ?? statusConfig.draft
  const StatusIcon = cfg.icon

  const isRegistrarOrSuperAdmin = user.role === 'registrar' || user.role === 'super_admin'
  const canSubmit = (user.role === 'faculty' || user.role === 'hod' || user.role === 'registrar' || user.role === 'super_admin') && workflow.status === 'draft'
  const canApprove = (user.role === 'hod' || user.role === 'registrar' || user.role === 'super_admin') && workflow.status === 'under_review'
  const canPublish = isRegistrarOrSuperAdmin && workflow.status !== 'published'
  const canRevert = (user.role === 'hod' || user.role === 'registrar' || user.role === 'super_admin') && workflow.status !== 'draft'

  async function handleTransition(action: 'submit' | 'approve' | 'publish' | 'revert') {
    setLoading(true)
    try {
      const res = await studentsApi.transitionWorkflow({
        programId: workflow?.programId || 'all',
        action,
      })
      onWorkflowUpdated(res)
      showToast(`Lifecycle status updated to ${res.status.toUpperCase()}.`)
    } catch {
      showToast('Failed to update result workflow status.', 'error')
    } finally {
      setLoading(false)
    }
  }

  async function handlePublishAndNotify() {
    setIsPublishingAndNotifying(true)
    try {
      const res = await studentsApi.publishAndNotifyBatch({
        programId: workflow?.programId || 'all',
        notes: customNotes.trim() || undefined,
      })
      onWorkflowUpdated(res.workflow)
      showToast(
        `✨ Results published and alert notifications dispatched to ${res.dispatchSummary.notifiedCount} students and faculty!`,
        'success'
      )
      setNotifyModalOpen(false)
      setCustomNotes('')
    } catch {
      showToast('Failed to dispatch batch result release.', 'error')
    } finally {
      setIsPublishingAndNotifying(false)
    }
  }

  return (
    <div className="rounded-xl border border-[#cbd5e1] bg-white px-4 py-2.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Status indicator */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0f172a] text-white shadow-2xs">
            <StatusIcon size={16} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${cfg.bg} ${cfg.text} ${cfg.border}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              {cfg.label}
            </span>
            <span className="text-xs font-semibold text-[#475569]">{workflow.semesterName}</span>
            <span className="hidden text-[11px] text-[#94a3b8] sm:inline">
              • Updated by <span className="font-semibold text-[#0f172a]">{workflow.updatedBy}</span> ({new Date(workflow.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
            </span>
          </div>
        </div>

        {/* Consolidated Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {canSubmit && (
            <button
              onClick={() => handleTransition('submit')}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4338ca] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#3730a3]"
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              <span>Submit for Moderation</span>
            </button>
          )}

          {canApprove && (
            <button
              onClick={() => handleTransition('approve')}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#15803d]"
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
              <span>Approve Moderated Marks</span>
            </button>
          )}

          {canPublish && (
            <button
              onClick={() => setNotifyModalOpen(true)}
              disabled={loading || isPublishingAndNotifying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:from-emerald-700 hover:to-indigo-800"
            >
              <BellRing size={13} className="text-emerald-200" />
              <span>Release &amp; Notify Cohort</span>
            </button>
          )}

          {/* Secondary Governance Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setActionsMenuOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#f1f5f9]"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
            >
              <MoreHorizontal size={14} />
              <span>Governance Actions</span>
              <ChevronDown size={13} className={actionsMenuOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
            </button>

            {actionsMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-9 z-30 w-60 rounded-xl border border-[#e2e8f0] bg-white p-1.5 text-xs shadow-lg"
              >
                {onExportConvocationClearance && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsMenuOpen(false)
                      onExportConvocationClearance()
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0f172a] hover:bg-[#eef2ff] hover:text-[#4338ca]"
                  >
                    <FileSpreadsheet size={14} className="text-[#4f46e5]" />
                    <span>Convocation Clearance Sheet</span>
                  </button>
                )}

                {workflow.status === 'published' && isRegistrarOrSuperAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loading || isPublishingAndNotifying}
                    onClick={() => {
                      setActionsMenuOpen(false)
                      setNotifyModalOpen(true)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0f172a] hover:bg-[#eef2ff] hover:text-[#4338ca] disabled:opacity-50"
                  >
                    <Bell size={14} className="text-[#4f46e5]" />
                    <span>Dispatch Student Alerts</span>
                  </button>
                )}

                {canRevert && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loading || isPublishingAndNotifying}
                    onClick={() => {
                      setActionsMenuOpen(false)
                      handleTransition('revert')
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50"
                  >
                    <RotateCcw size={14} />
                    <span>Roll Back Status</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false)
                    setShowHistory((prev) => !prev)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left font-semibold text-[#334155] hover:bg-[#f8fafc]"
                >
                  <span className="flex items-center gap-2">
                    <History size={14} />
                    <span>{showHistory ? 'Hide Audit Trail' : 'View Audit Trail'}</span>
                  </span>
                  <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-bold text-[#64748b]">
                    {workflow.history?.length || 0}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation & Notification Dispatch Modal */}
      <Modal
        open={notifyModalOpen}
        onClose={() => setNotifyModalOpen(false)}
        title="Batch Marksheet Release & Student Notifications"
        description="Publish certified examination results and instantly dispatch real-time in-app portal alerts across the student cohort."
        widthClassName="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          {/* Target Summary Pill */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-indigo-950">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-xs">Target Academic Cohort</span>
              <span className="rounded-full bg-indigo-200/80 px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-800">
                {workflow.semesterName || 'All Semesters'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Certifying authority: <strong>Office of the Controller of Examinations (Prof. Neha Iyer)</strong>
            </p>
          </div>

          {/* In-App Notification Preview */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              <Sparkles size={12} className="text-indigo-600" />
              <span>Student In-App Notification Card Preview</span>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <p className="font-bold text-emerald-950">🎓 Official Semester Results Released — LJ University</p>
              </div>
              <p className="mt-1 text-[11px] text-emerald-800 leading-relaxed">
                Your official semester marksheet and verified QR credential for {workflow.semesterName} have been certified and published by the Controller of Examinations. SGPA &amp; regulation status are now updated.
              </p>
              <div className="mt-2 flex items-center justify-between text-[10px] text-emerald-700">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <CheckCheck size={12} /> Broadcast to Student Accounts
                </span>
                <span className="font-mono">Just now</span>
              </div>
            </div>
          </div>

          {/* Custom Release Note */}
          <div>
            <label htmlFor="dispatch-note" className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
              Official Endorsement / Release Note (Optional)
            </label>
            <input
              id="dispatch-note"
              type="text"
              placeholder="e.g. Approved and certified by Central Academic Council on Oct 2026..."
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 shadow-2xs outline-none focus:border-indigo-500"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setNotifyModalOpen(false)}
              disabled={isPublishingAndNotifying}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePublishAndNotify}
              disabled={isPublishingAndNotifying}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-emerald-700 hover:to-indigo-800 transition disabled:opacity-70"
            >
              {isPublishingAndNotifying ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Dispatching Alerts...</span>
                </>
              ) : (
                <>
                  <BellRing size={14} />
                  <span>Confirm Release &amp; Dispatch Alerts</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* History Drawer */}
      {showHistory && (
        <div className="mt-4 border-t border-[#e2e8f0] pt-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
            Result Publishing Lifecycle Timeline
          </h4>
          <div className="mt-2 divide-y divide-[#f1f5f9] rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-2">
            {workflow.history && workflow.history.length > 0 ? (
              workflow.history.map((h) => (
                <div key={h.id} className="flex items-center justify-between p-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#0f172a]">{h.byUser}</span>
                    <span className="rounded bg-[#e2e8f0] px-1.5 py-0.2 text-[10px] uppercase font-bold text-[#475569]">
                      {h.byRole}
                    </span>
                    <span className="text-[#64748b]">transitioned status to</span>
                    <span className="font-bold uppercase text-[#4338ca]">{h.toStatus}</span>
                  </div>
                  <span className="text-[11px] text-[#94a3b8]">
                    {new Date(h.at).toLocaleDateString()} {new Date(h.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            ) : (
              <p className="p-3 text-center text-xs text-[#94a3b8]">No prior transitions recorded.</p>
            )}
          </div>
        </div>
      )}

      {/* Student View Warning Notice if Unpublished */}
      {workflow.status !== 'published' && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#fffbeb] p-2.5 text-xs text-[#92400e]">
          <ShieldAlert size={16} className="shrink-0 text-[#f59e0b]" />
          <span>
            <strong className="font-semibold">Notice:</strong> Results are currently in <strong>{cfg.label}</strong> mode. Students logging into the portal will see an official under-moderation notice until you click &quot;Publish to Students&quot;.
          </span>
        </div>
      )}
    </div>
  )
}
