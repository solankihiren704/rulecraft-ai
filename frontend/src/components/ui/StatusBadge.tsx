import { AlertCircle, Archive, CheckCircle2, Clock, Sparkles, Award } from 'lucide-react'

const STATUS_STYLES: Record<string, { classes: string; dot: string; icon: typeof CheckCircle2 }> = {
  // Positive / Passing / Published
  published: { classes: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20', dot: 'bg-emerald-500', icon: CheckCircle2 },
  active: { classes: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20', dot: 'bg-emerald-500', icon: CheckCircle2 },
  eligible: { classes: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20', dot: 'bg-emerald-500', icon: CheckCircle2 },
  promoted: { classes: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20', dot: 'bg-emerald-500', icon: CheckCircle2 },
  passed: { classes: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20', dot: 'bg-emerald-500', icon: CheckCircle2 },
  distinction: { classes: 'bg-purple-50 text-purple-700 ring-1 ring-purple-600/25', dot: 'bg-purple-500', icon: Award },

  // Condonation / Grace Shortfall
  passed_with_grace: { classes: 'bg-violet-50 text-violet-700 ring-1 ring-violet-600/25', dot: 'bg-violet-500', icon: Sparkles },

  // Remedial / ATKT / Warning / Review
  draft: { classes: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/25', dot: 'bg-amber-500', icon: Clock },
  review: { classes: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/25', dot: 'bg-amber-500', icon: Clock },
  under_review: { classes: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/25', dot: 'bg-amber-500', icon: Clock },
  eligible_with_conditions: { classes: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/25', dot: 'bg-amber-500', icon: Clock },
  promoted_with_atkt: { classes: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/25', dot: 'bg-amber-500', icon: Clock },

  // Detained / Failed / Suspended / Rejected
  detained: { classes: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20', dot: 'bg-rose-500', icon: AlertCircle },
  failed: { classes: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20', dot: 'bg-rose-500', icon: AlertCircle },
  suspended: { classes: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20', dot: 'bg-rose-500', icon: AlertCircle },
  not_eligible: { classes: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20', dot: 'bg-rose-500', icon: AlertCircle },
  rejected: { classes: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20', dot: 'bg-rose-500', icon: AlertCircle },

  // Administrative / Archival
  approved: { classes: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20', dot: 'bg-sky-500', icon: CheckCircle2 },
  graduated: { classes: 'bg-blue-50 text-blue-700 ring-1 ring-blue-600/20', dot: 'bg-blue-500', icon: CheckCircle2 },
  archived: { classes: 'bg-slate-100 text-slate-600 ring-1 ring-slate-500/20', dot: 'bg-slate-400', icon: Archive },
}

export default function StatusBadge({ status, label }: { status: string; label?: string }) {
  const normKey = (status || '').toLowerCase().trim()
  const style = STATUS_STYLES[normKey] ?? { classes: 'bg-slate-100 text-slate-700 ring-1 ring-slate-500/20', dot: 'bg-slate-400', icon: Clock }
  const Icon = style.icon

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${style.classes}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <Icon size={12} className="shrink-0 opacity-80" />
      <span>{(label ?? status).replace(/_/g, ' ')}</span>
    </span>
  )
}
