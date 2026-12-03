import { useState, useEffect } from 'react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import type { Control, UseFormRegister, UseFormSetValue } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, X, Check, Wand2, Sparkles, Loader2 } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import Modal from '@/components/ui/Modal'
import FormField, { inputClassName } from '@/components/ui/FormField'
import ToggleSwitch from '@/components/ui/ToggleSwitch'
import * as rulesApi from '@/api/rules'
import { generateRule } from '@/api/ai'
import { ApiRequestError } from '@/api/client'
import { operatorSymbols } from '@/utils/conditionTree'
import type { RegulationWithRuleCount } from '@/api/regulations'
import type { ConditionGroup, ConditionNode, Rule, RuleType } from '@/types'

export const COMMON_RULE_FIELDS = [
  { id: 'attendancePercent', label: 'Attendance %', desc: 'Attendance percentage (0-100)', defaultOp: 'gte', defaultVal: '75', example: 'attendancePercent >= 75' },
  { id: 'marks', label: 'Marks', desc: 'Course marks (0-100)', defaultOp: 'gte', defaultVal: '40', example: 'marks >= 40' },
  { id: 'subjectMarks', label: 'Subject Marks', desc: 'Specific subject score (0-100)', defaultOp: 'gte', defaultVal: '40', example: 'subjectMarks >= 40' },
  { id: 'cgpa', label: 'CGPA', desc: 'Cumulative GPA (0.0 - 10.0)', defaultOp: 'gte', defaultVal: '5.0', example: 'cgpa >= 5.0' },
  { id: 'gpa', label: 'GPA', desc: 'Semester GPA (0.0 - 10.0)', defaultOp: 'gte', defaultVal: '4.0', example: 'gpa >= 4.0' },
  { id: 'activeBacklogs', label: 'Active Backlogs', desc: 'Current active backlog count', defaultOp: 'lte', defaultVal: '2', example: 'activeBacklogs <= 2' },
  { id: 'credits', label: 'Credits Earned', desc: 'Total academic credits', defaultOp: 'gte', defaultVal: '20', example: 'credits >= 20' },
  { id: 'grade', label: 'Letter Grade', desc: 'Letter grade (A, B, C, F)', defaultOp: 'eq', defaultVal: 'A', example: 'grade = A' },
  { id: 'shortfallMarks', label: 'Shortfall Marks', desc: 'Marks needed for grace', defaultOp: 'lte', defaultVal: '5', example: 'shortfallMarks <= 5' },
  { id: 'medicalCertificate', label: 'Medical Cert', desc: 'Valid medical certificate provided', defaultOp: 'eq', defaultVal: 'true', example: 'medicalCertificate = true' },
] as const

export const ruleTypes: { id: RuleType; label: string; badgeColor: string; description: string }[] = [
  { id: 'attendance', label: 'Attendance', badgeColor: 'bg-blue-50 text-blue-700 border-blue-200', description: 'Exam eligibility & minimum attendance criteria' },
  { id: 'passing', label: 'Passing Criteria', badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200', description: 'Minimum scores & passing conditions' },
  { id: 'grading', label: 'Grading', badgeColor: 'bg-purple-50 text-purple-700 border-purple-200', description: 'Letter grade mapping & CGPA calculation' },
  { id: 'promotion', label: 'Promotion', badgeColor: 'bg-amber-50 text-amber-700 border-amber-200', description: 'Progression to the next academic semester/year' },
  { id: 'backlog', label: 'Backlog / ATKT', badgeColor: 'bg-rose-50 text-rose-700 border-rose-200', description: 'Allowed backlog limits and repeat rules' },
  { id: 'grace_marks', label: 'Grace Marks', badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200', description: 'Condonation & grace points threshold' },
]

export const operators = [
  { id: 'gte', label: '≥ (at least)' },
  { id: 'lte', label: '≤ (at most)' },
  { id: 'gt', label: '> (greater than)' },
  { id: 'lt', label: '< (less than)' },
  { id: 'eq', label: '= (equals)' },
  { id: 'neq', label: '≠ (not equal)' },
]

const leafConditionSchema = z.object({
  type: z.literal('condition'),
  field: z.string().min(1, 'Field is required.'),
  operator: z.enum(['gte', 'lte', 'gt', 'lt', 'eq', 'neq']),
  value: z.string().min(1, 'Value is required.'),
})

export const conditionNodeSchema: z.ZodType<ConditionNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    leafConditionSchema,
    z.object({
      type: z.literal('group'),
      operator: z.enum(['AND', 'OR']),
      children: z.array(conditionNodeSchema).min(1, 'A group must contain at least one condition.'),
    }),
  ]),
)

const schema = z.object({
  name: z.string().min(3, 'Rule name must be at least 3 characters.'),
  regulationId: z.string().min(1, 'Select a regulation.'),
  type: z.enum(['attendance', 'passing', 'grading', 'promotion', 'backlog', 'grace_marks']),
  outcome: z.string().min(2, 'Describe the outcome or decision.'),
  active: z.boolean(),
  conditionTree: conditionNodeSchema,
})

export type RuleFormValues = z.infer<typeof schema>
const topLevelFields: (keyof RuleFormValues)[] = ['name', 'regulationId', 'type', 'outcome', 'active']

export function normalizeToGroup(node: ConditionNode): ConditionGroup {
  return node.type === 'group' ? node : { type: 'group', operator: 'AND', children: [node] }
}

const emptyCondition = { type: 'condition' as const, field: '', operator: 'gte' as const, value: '' }

interface ConditionGroupEditorProps {
  control: Control<RuleFormValues>
  register: UseFormRegister<RuleFormValues>
  setValue?: UseFormSetValue<RuleFormValues>
  path: string
  depth: number
}

export function ConditionGroupEditor({ control, register, setValue, path, depth }: ConditionGroupEditorProps) {
  const { fields, append, remove } = useFieldArray({ control, name: `${path}.children` as 'conditionTree.children' })

  return (
    <div className={depth > 0 ? 'ml-3 border-l-2 border-indigo-200 pl-4 my-2' : ''}>
      <datalist id="rule-common-fields-list">
        {COMMON_RULE_FIELDS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label} ({f.example})
          </option>
        ))}
      </datalist>

      <div className="mb-3 flex items-center gap-2">
        <select
          {...register(`${path}.operator` as 'conditionTree.operator')}
          className="rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-xs font-bold text-indigo-700 shadow-xs outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="AND">AND (All match)</option>
          <option value="OR">OR (Any matches)</option>
        </select>
        <span className="text-[11px] font-medium text-slate-500">of the criteria below must be satisfied:</span>
      </div>

      <div className="space-y-3">
        {fields.map((field, index) => {
          const childPath = `${path}.children.${index}`
          const isGroup = (field as unknown as ConditionNode).type === 'group'
          return (
            <div key={field.id} className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 transition hover:border-slate-300">
              <div className="flex items-start gap-2.5">
                {isGroup ? (
                  <div className="flex-1 rounded-lg border border-dashed border-indigo-200 bg-white p-3">
                    <ConditionGroupEditor control={control} register={register} setValue={setValue} path={childPath} depth={depth + 1} />
                  </div>
                ) : (
                  <div className="grid flex-1 grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      list="rule-common-fields-list"
                      placeholder="field (e.g. attendancePercent)"
                      className={`${inputClassName} !text-xs font-mono`}
                      {...register(`${childPath}.field` as 'conditionTree.children.0.field')}
                    />
                    <select className={`${inputClassName} !text-xs`} {...register(`${childPath}.operator` as 'conditionTree.children.0.operator')}>
                      {operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.label}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="threshold (e.g. 75, 40, A)"
                      className={`${inputClassName} !text-xs font-mono font-medium`}
                      {...register(`${childPath}.value` as 'conditionTree.children.0.value')}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fields.length > 1 && remove(index)}
                  disabled={fields.length === 1}
                  className="mt-1.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-20"
                  aria-label="Remove condition"
                >
                  <X size={15} />
                </button>
              </div>

              {!isGroup && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/60 text-[11px] text-slate-500">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Presets:</span>
                  {COMMON_RULE_FIELDS.slice(0, 6).map((cf) => (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => {
                        if (setValue) {
                          setValue(`${childPath}.field` as 'conditionTree.children.0.field', cf.id, { shouldValidate: true })
                          setValue(`${childPath}.operator` as 'conditionTree.children.0.operator', cf.defaultOp as 'gte', { shouldValidate: true })
                          setValue(`${childPath}.value` as 'conditionTree.children.0.value', cf.defaultVal, { shouldValidate: true })
                        }
                      }}
                      className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-2xs"
                      title={cf.desc}
                    >
                      {cf.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => append(emptyCondition)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
        >
          <Plus size={13} /> Add Condition
        </button>
        <button
          type="button"
          onClick={() => append({ type: 'group', operator: 'AND', children: [emptyCondition] })}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
        >
          <Plus size={13} /> Add Nested Group
        </button>
      </div>
    </div>
  )
}

export function ConditionTreeBadges({ node, depth = 0 }: { node: ConditionNode; depth?: number }) {
  if (node.type === 'condition') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 font-mono text-[11px] shadow-2xs">
        <span className="text-slate-600 font-medium">{node.field}</span>
        <span className="font-bold text-indigo-600">{operatorSymbols[node.operator] ?? node.operator}</span>
        <span className="font-bold text-slate-900">{node.value}</span>
      </span>
    )
  }
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${depth > 0 ? 'rounded-lg border border-dashed border-indigo-200/80 bg-indigo-50/20 px-2.5 py-1' : ''}`}>
      {node.children.map((child, i) => (
        <span key={i} className="inline-flex flex-wrap items-center gap-1.5">
          {i > 0 && (
            <span className="rounded-md bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider">
              {node.operator}
            </span>
          )}
          <ConditionTreeBadges node={child} depth={depth + 1} />
        </span>
      ))}
    </span>
  )
}

const TEMPLATES: { label: string; type: RuleType; name: string; outcome: string; node: ConditionNode }[] = [
  {
    label: '75% Attendance Requirement',
    type: 'attendance',
    name: 'Minimum 75% Attendance for Examination',
    outcome: 'ELIGIBLE_FOR_EXAM',
    node: {
      type: 'group',
      operator: 'AND',
      children: [{ type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' }],
    },
  },
  {
    label: 'Standard Passing (40% Marks)',
    type: 'passing',
    name: 'Mandatory 40% Minimum Passing Score',
    outcome: 'PASSED',
    node: {
      type: 'group',
      operator: 'AND',
      children: [{ type: 'condition', field: 'marks', operator: 'gte', value: '40' }],
    },
  },
  {
    label: 'Grade A Distinction (80+ Marks)',
    type: 'grading',
    name: 'Grade A Distinction',
    outcome: 'GRADE_A',
    node: {
      type: 'group',
      operator: 'AND',
      children: [{ type: 'condition', field: 'marks', operator: 'gte', value: '80' }],
    },
  },
  {
    label: 'Year Promotion (Max 2 Backlogs)',
    type: 'promotion',
    name: 'Progression with Max 2 Backlogs Allowed',
    outcome: 'PROMOTED_TO_NEXT_YEAR',
    node: {
      type: 'group',
      operator: 'AND',
      children: [
        { type: 'condition', field: 'activeBacklogs', operator: 'lte', value: '2' },
        { type: 'condition', field: 'cgpa', operator: 'gte', value: '4.5' },
      ],
    },
  },
  {
    label: 'Grace Marks Condonation (<= 5 Marks)',
    type: 'grace_marks',
    name: 'Up to 5 Grace Marks Condonation',
    outcome: 'GRACE_MARKS_APPLIED_PASS',
    node: {
      type: 'group',
      operator: 'AND',
      children: [
        { type: 'condition', field: 'shortfallMarks', operator: 'lte', value: '5' },
        { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' },
      ],
    },
  },
]

interface RuleBuilderModalProps {
  open: boolean
  onClose: () => void
  regulationId: string
  regulations?: RegulationWithRuleCount[]
  ruleToEdit?: Rule | null
  onSuccess: (rule: Rule, isEdit: boolean) => void
}

export default function RuleBuilderModal({
  open,
  onClose,
  regulationId,
  regulations = [],
  ruleToEdit,
  onSuccess,
}: RuleBuilderModalProps) {
  const { showToast } = useToast()
  const [aiPrompt, setAiPrompt] = useState('')
  const [isGeneratingAi, setIsGeneratingAi] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RuleFormValues>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (!open) return
    if (ruleToEdit) {
      reset({
        name: ruleToEdit.name,
        regulationId: ruleToEdit.regulationId,
        type: ruleToEdit.type,
        outcome: ruleToEdit.outcome,
        active: ruleToEdit.active,
        conditionTree: normalizeToGroup(ruleToEdit.conditionTree),
      })
    } else {
      reset({
        name: '',
        regulationId: regulationId || regulations[0]?.id || '',
        type: 'attendance',
        outcome: 'ELIGIBLE',
        active: true,
        conditionTree: {
          type: 'group',
          operator: 'AND',
          children: [{ type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' }],
        },
      })
    }
  }, [open, ruleToEdit, regulationId, regulations, reset])

  function applyTemplate(tpl: (typeof TEMPLATES)[number]) {
    setValue('type', tpl.type)
    setValue('name', tpl.name)
    setValue('outcome', tpl.outcome)
    setValue('conditionTree', normalizeToGroup(tpl.node))
  }

  async function handleAiGenerate() {
    if (!aiPrompt.trim()) {
      showToast('Please type a rule description first.', 'error')
      return
    }
    setIsGeneratingAi(true)
    try {
      const generated = await generateRule(aiPrompt.trim(), regulationId)
      setValue('name', generated.name, { shouldValidate: true })
      setValue('type', generated.type, { shouldValidate: true })
      setValue('outcome', generated.outcome, { shouldValidate: true })
      setValue('conditionTree', normalizeToGroup(generated.conditionTree), { shouldValidate: true })
      showToast(
        generated.isAiGenerated
          ? '✨ Rule successfully compiled by Google Gemini AI!'
          : '⚡ Rule generated and populated into the logic builder!',
        'success',
      )
      setAiPrompt('')
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'AI generation failed.', 'error')
    } finally {
      setIsGeneratingAi(false)
    }
  }

  async function onSubmit(values: RuleFormValues) {
    try {
      if (ruleToEdit) {
        const { regulationId: _discard, ...updateInput } = values
        const updated = await rulesApi.update(ruleToEdit.id, updateInput)
        onSuccess(updated, true)
        showToast(`Rule "${updated.name}" updated successfully.`)
      } else {
        const created = await rulesApi.create(values)
        onSuccess(created, false)
        showToast(`Rule "${created.name}" created successfully.`)
      }
      onClose()
    } catch (err) {
      if (err instanceof ApiRequestError && err.fieldErrors) {
        for (const [field, message] of Object.entries(err.fieldErrors)) {
          if (topLevelFields.includes(field as keyof RuleFormValues)) {
            setError(field as keyof RuleFormValues, { message })
          }
        }
      } else {
        showToast(err instanceof ApiRequestError ? err.message : 'Failed to save rule.', 'error')
      }
    }
  }

  return (
    <Modal
      open={open}
      title={ruleToEdit ? 'Edit Academic Rule' : 'Build New Decision Rule'}
      onClose={onClose}
      widthClassName="max-w-3xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {!ruleToEdit && (
          <div className="space-y-3">
            {/* Google Gemini AI Rule Generator Bar */}
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-purple-50/50 to-white p-4 shadow-xs">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <Sparkles size={15} className="text-indigo-600 animate-pulse" />
                  <span>Google Gemini AI Rule Generator</span>
                </div>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  Natural Language $\rightarrow$ Logic
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mb-2.5">
                Type your academic policy in plain English or Gujarati (e.g. <em>"Students need at least 75% attendance to sit for final exams"</em> or <em>"Award distinction grade for scores &ge; 80"</em>).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. Minimum 75% attendance required for exams, medical condonation up to 65%..."
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAiGenerate()
                    }
                  }}
                  className={`${inputClassName} !text-xs !py-1.5 flex-1 bg-white font-medium`}
                />
                <button
                  type="button"
                  onClick={handleAiGenerate}
                  disabled={isGeneratingAi || !aiPrompt.trim()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isGeneratingAi ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  {isGeneratingAi ? 'Compiling...' : 'Generate with Gemini'}
                </button>
              </div>
            </div>

            {/* Quick Templates Bar */}
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3">
              <div className="flex items-center gap-1.5 mb-1.5 text-slate-800 font-semibold text-xs">
                <Wand2 size={13} className="text-slate-500" />
                <span>Instant Presets:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATES.map((tpl, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-2xs"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Rule Name" htmlFor="rule-name" error={errors.name?.message} required>
            <input id="rule-name" placeholder="e.g. 75% Mandatory Attendance" className={inputClassName} {...register('name')} />
          </FormField>

          <FormField label="Rule Category" htmlFor="rule-type" error={errors.type?.message} required>
            <select id="rule-type" className={inputClassName} {...register('type')}>
              {ruleTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} — {t.description}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        {regulations.length > 0 && !regulationId && (
          <FormField label="Regulation" htmlFor="rule-regulation" error={errors.regulationId?.message} required>
            <select id="rule-regulation" className={inputClassName} disabled={!!ruleToEdit} {...register('regulationId')}>
              {regulations.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
          </FormField>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">Condition Tree (Logic Engine)</label>
            <span className="text-[11px] text-slate-500">Combines criteria with AND / OR</span>
          </div>
          {errors.conditionTree && (
            <p className="mb-2 text-xs font-semibold text-rose-600">Please provide valid fields and values for all conditions.</p>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <ConditionGroupEditor control={control} register={register} setValue={setValue} path="conditionTree" depth={0} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <FormField
            label="Decision Outcome"
            htmlFor="rule-outcome"
            error={errors.outcome?.message}
            hint="Action or status assigned when conditions evaluate true (e.g. ELIGIBLE, PASSED, GRADE_A)"
            required
          >
            <input id="rule-outcome" placeholder="e.g. ELIGIBLE_FOR_EXAM" className={inputClassName} {...register('outcome')} />
          </FormField>

          <div className="pb-4">
            <Controller
              control={control}
              name="active"
              render={({ field }) => (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Rule Active Status</p>
                    <p className="text-[10px] text-slate-500">Participates in evaluations immediately</p>
                  </div>
                  <ToggleSwitch checked={field.value} onChange={() => field.onChange(!field.value)} label={field.value ? 'Active' : 'Inactive'} />
                </div>
              )}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Check size={14} />
            {isSubmitting ? 'Saving...' : ruleToEdit ? 'Save Changes' : 'Create Rule'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
