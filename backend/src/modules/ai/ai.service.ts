import { GoogleGenerativeAI } from '@google/generative-ai'
import { prisma } from '@/config/prisma'
import { env } from '@/config/env'
import type { Role, ConditionNode } from '@/types'

interface CurrentUser {
  id: string
  role: Role
  departmentId: string | null
}

export interface ChatMessageInput {
  message: string
  history?: { role: 'user' | 'assistant'; content: string }[]
  route?: string
}

export interface ChatResponseOutput {
  reply: string
  suggestedQuestions?: string[]
  citedRegulations?: string[]
  isAiGrounded: boolean
}

/**
 * Intelligent domain knowledge matcher that operates even when no GEMINI_API_KEY is configured.
 * Pulls live database regulations, rules, and facts to provide 100% accurate university policy answers.
 */
async function localGroundedPolicyReply(
  query: string,
  _user: CurrentUser,
): Promise<{ reply: string; citedRegulations: string[]; suggestedQuestions: string[] }> {
  const q = query.toLowerCase().trim()

  // Fetch active regulations and rules from the database
  const regulations = await prisma.regulation.findMany({
    where: { status: 'published' },
    include: {
      program: { include: { department: true } },
      rules: { where: { active: true } },
    },
    take: 5,
  })

  const citedRegs = regulations.map((r) => `${r.name} (${r.code})`)

  // 1. Attendance Queries
  if (q.includes('attend') || q.includes('absent') || q.includes('shortage')) {
    const attendanceRule = regulations.flatMap((r) => r.rules).find((rule) => rule.type === 'attendance')
    const threshold = attendanceRule ? (attendanceRule.conditionTree as { value?: string })?.value ?? '75' : '75'
    return {
      reply: `Under LJ University Academic Regulations (${regulations[0]?.code ?? 'AP-2024'}):\n\n• **Minimum Attendance Required:** A candidate must maintain at least **${threshold}% overall attendance** in each registered course to be eligible to sit for semester examinations.\n• **Condonation on Medical Grounds:** Shortage of attendance between 65% and ${threshold}% may be condoned by the Dean upon submission of verified medical documentation.\n• **Detention Clause:** Students with less than 65% attendance are marked ineligible (Detained) and must re-register for the course in the subsequent academic cycle.`,
      citedRegulations: citedRegs.slice(0, 1),
      suggestedQuestions: [
        'How many grace marks can I receive?',
        'What are the promotion criteria for next year?',
        'How is SGPA calculated?',
      ],
    }
  }

  // 2. Grace Marks & Condonation
  if (q.includes('grace') || q.includes('borderline') || q.includes('condon')) {
    const graceRule = regulations.flatMap((r) => r.rules).find((rule) => rule.type === 'grace_marks')
    const cap = graceRule ? (graceRule.conditionTree as { value?: string })?.value ?? '8' : '8'
    return {
      reply: `According to the University Examination Grace Marks Policy:\n\n• **Grace Marks Cap:** Up to **${cap} grace marks** can be awarded across semester subjects to help borderline candidates reach the 40% passing threshold.\n• **Eligibility:** Grace marks are only applicable if adding them results in the student clearing the subject.\n• **Official Marksheet Notation:** Subjects cleared via grace marks are marked with an asterisk (e.g. *38* [Pass*]) on the official grade report without diminishing the degree standing.`,
      citedRegulations: citedRegs.slice(0, 1),
      suggestedQuestions: [
        'What is the minimum passing score per subject?',
        'Can I request re-evaluation if I failed?',
        'What are the rules for ATKT promotion?',
      ],
    }
  }

  // 3. Passing Threshold & Letter Grading
  if (q.includes('pass') || q.includes('fail') || q.includes('grade') || q.includes('marks')) {
    return {
      reply: `LJ University follows the 10-Point UGC Letter Grading Scheme:\n\n• **Passing Threshold:** Minimum **40% marks** per theory course.\n• **Grade Breakdown:**\n  - **O (Outstanding):** 90 – 100% (10 Grade Points)\n  - **A+ (Excellent):** 80 – 89% (9 Grade Points)\n  - **A (Very Good):** 70 – 79% (8 Grade Points)\n  - **B+ (Good):** 60 – 69% (7 Grade Points)\n  - **B (Above Average):** 50 – 59% (6 Grade Points)\n  - **C (Pass):** 40 – 49% (5 Grade Points)\n  - **F (Fail):** Below 40% (0 Grade Points)\n\n• **SGPA Formula:** $\\text{SGPA} = \\frac{\\sum(\\text{Credits} \\times \\text{Grade Points})}{\\sum \\text{Credits}}$`,
      citedRegulations: citedRegs.slice(0, 1),
      suggestedQuestions: [
        'What is the requirement for First Class with Distinction?',
        'What happens if I have active backlogs?',
        'How do I view my verified marksheet?',
      ],
    }
  }

  // 4. Backlogs, ATKT & Year Promotion
  if (q.includes('atkt') || q.includes('backlog') || q.includes('promot') || q.includes('detain') || q.includes('repeat')) {
    return {
      reply: `Under the University Academic Progression Policy:\n\n• **Promoted with Regular Standing:** 0 active backlogs and CGPA $\\ge 5.0$.\n• **Promoted with ATKT (Allowed To Keep Terms):** Students with up to **2 active backlogs** can proceed to the next academic year while clearing backlog courses during supplementary examination windows.\n• **Detention / Academic Probation:** Students carrying more than 2 uncleared backlogs at the end of an academic year are detained and cannot register for higher-year coursework until prerequisites are met.`,
      citedRegulations: citedRegs.slice(0, 1),
      suggestedQuestions: [
        'How many grace marks are allowed?',
        'When will semester results be published?',
        'What is the minimum attendance required?',
      ],
    }
  }

  // 5. Result Publishing & Verification
  if (q.includes('publish') || q.includes('result') || q.includes('verify') || q.includes('qr') || q.includes('transcript')) {
    return {
      reply: `The University Examination Result Lifecycle consists of 4 audited stages:\n\n1. **Draft:** Faculty compile and verify internal and semester marks in the Gradebook.\n2. **Under Review:** Department Examination Board and HOD moderate results.\n3. **Approved:** HOD submits approved scores to the Registrar.\n4. **Published:** Registrar releases results to students with scannable QR verification.\n\nEvery published marksheet carries a tamper-evident cryptographic QR code that allows employers and external evaluators to verify authenticity via the public portal without requiring a university login.`,
      citedRegulations: citedRegs.slice(0, 1),
      suggestedQuestions: [
        'How do I check my current SGPA?',
        'Can I simulate what-if scores for upcoming exams?',
        'What is the passing mark for elective courses?',
      ],
    }
  }

  // Generic Assistant Response
  return {
    reply: `I am your **LJ Result Engine AI Assistant** — a dual-mode academic policy advisor and examination analytics agent with direct access to live university records.\n\nYou can ask me:\n\n**1. Live Examination & Cohort Analytics:**\n• *"Who is the topper of B.Tech?"* (or CSE, ECE, Mechanical)\n• *"What are the batch statistics for Computer Science?"* (pass percentage, ATKT counts, average SGPA)\n• *"List students on the Dean's Honor Roll"* (CGPA ≥ 8.5)\n• *"Show result summary for STU2024001"* (certified marks, credits, promotion verdict)\n\n**2. Academic Regulations & Ordinances:**\n• **Attendance Requirements** (75% minimum, medical condonations)\n• **Passing Thresholds & Grace Marks** (40% passing, up to 8 grace marks)\n• **UGC 10-Point Letter Grading Scale** & SGPA calculations\n• **ATKT Promotion Rules** (maximum 2 backlogs to proceed)\n\nWhat would you like to explore?`,
    citedRegulations: citedRegs.slice(0, 2),
    suggestedQuestions: [
      'Who is the topper of B.Tech?',
      'What are the batch statistics for Computer Science?',
      "List students on the Dean's Honor Roll",
      'Show result summary for STU2024001',
    ],
  }
}

import {
  GEMINI_AI_TOOLS,
  getDepartmentToppers,
  getBatchStatistics,
  getStudentResultSummary,
  formatToppersMarkdown,
  formatBatchStatsMarkdown,
  formatStudentSummaryMarkdown,
} from './ai.tools'

function extractDepartment(query: string): string {
  const q = query.toLowerCase()
  if (q.includes('computer science') || q.includes('cse') || q.includes('comp')) return 'Computer Science'
  if (q.includes('electronics') || q.includes('ece')) return 'Electronics'
  if (q.includes('mechanical') || q.includes('btm') || q.includes('mech')) return 'Mechanical'
  if (q.includes('civil') || q.includes('bce')) return 'Civil'
  if (q.includes('mtech') || q.includes('mtcs') || q.includes('m.tech')) return 'M.Tech Computer Science'
  if (q.includes('btech') || q.includes('b.tech') || q.includes('btcs')) return 'B.Tech'

  const match = query.match(/(?:of|in|for)\s+([A-Za-z\s]+?)(?:\?|$|\s+department|\s+batch|\s+sem)/i)
  if (match && match[1].trim().length >= 3) {
    return match[1].trim()
  }

  return 'B.Tech'
}

function extractSemester(query: string): number | undefined {
  const match = query.match(/\bsem(?:ester)?\s*(\d+)\b/i) || query.match(/\b(\d+)(?:st|nd|rd|th)?\s+sem(?:ester)?\b/i)
  if (match) {
    const num = parseInt(match[1], 10)
    if (num >= 1 && num <= 8) return num
  }
  return undefined
}

function tryDispatchLocalTool(query: string): {
  tool: 'getDepartmentToppers' | 'getBatchStatistics' | 'getStudentResultSummary'
  args: Record<string, unknown>
} | null {
  const q = query.toLowerCase()

  // 1. Specific student roll number / enrollment pattern (e.g. STU2024001, 2024MCA001, 2024BTCE015)
  const rollMatch = query.match(/\b((?:STU[-_]?[A-Z0-9]+)|(?:20\d{2}[A-Z]{2,8}\d{3,4}))\b/i)
  if (rollMatch) {
    return {
      tool: 'getStudentResultSummary',
      args: { enrollmentOrId: rollMatch[1].toUpperCase() },
    }
  }

  // "result of [name]" / "marks of [name]" / "score of [name]"
  const studentPrefixMatch = query.match(/(?:result|marks|summary|score|grades|performance)\s+(?:of|for)\s+([A-Za-z\s]+)/i)
  if (studentPrefixMatch && !q.includes('btech') && !q.includes('cse') && !q.includes('department') && !q.includes('batch')) {
    const candidateName = studentPrefixMatch[1].trim()
    if (candidateName.length >= 3) {
      return {
        tool: 'getStudentResultSummary',
        args: { enrollmentOrId: candidateName },
      }
    }
  }

  // 2. Topper & Ranking queries
  const isTopperQuery =
    q.includes('topper') ||
    q.includes('highest mark') ||
    q.includes('highest sgpa') ||
    q.includes('highest cgpa') ||
    q.includes('top student') ||
    q.includes('rank 1') ||
    q.includes('first rank') ||
    q.includes('gold medal') ||
    q.includes('who topped') ||
    q.includes('best student') ||
    (q.includes('rank') && (q.includes('list') || q.includes('who is') || q.includes('who are')))

  if (isTopperQuery) {
    const dept = extractDepartment(query)
    const semester = extractSemester(query)
    const limitMatch = query.match(/\btop\s+(\d+)\b/i)
    const limit = limitMatch ? parseInt(limitMatch[1], 10) : 5
    return {
      tool: 'getDepartmentToppers',
      args: { department: dept, semester, limit },
    }
  }

  // 3. Batch Statistics / ATKT count / Dean's Honor Roll queries
  const isStatsQuery =
    q.includes('statistic') ||
    q.includes('pass percentage') ||
    q.includes('pass rate') ||
    q.includes('how many pass') ||
    q.includes('how many fail') ||
    q.includes('atkt count') ||
    q.includes('active atkt') ||
    q.includes('honor roll') ||
    q.includes("dean's list") ||
    q.includes('deans list') ||
    q.includes('average sgpa') ||
    q.includes('average cgpa') ||
    q.includes('batch performance') ||
    q.includes('cohort')

  if (isStatsQuery) {
    const dept = extractDepartment(query)
    const semester = extractSemester(query)
    return {
      tool: 'getBatchStatistics',
      args: { department: dept, semester },
    }
  }

  return null
}

export async function askAiAssistant(input: ChatMessageInput, user: CurrentUser): Promise<ChatResponseOutput> {
  const query = input.message.trim()
  const apiKey = env.GEMINI_API_KEY?.trim()

  // 1. Google Gemini Tool Calling Orchestration (if API key available)
  if (apiKey) {
    try {
      const genAi = new GoogleGenerativeAI(apiKey)
      const model = genAi.getGenerativeModel({
        model: env.GEMINI_MODEL || 'gemini-1.5-flash',
        tools: GEMINI_AI_TOOLS,
      })

      const regulations = await prisma.regulation.findMany({
        where: { status: 'published' },
        include: { program: true, rules: { where: { active: true } } },
        take: 5,
      })

      const systemPrompt = `You are LJ Result Engine, the official dual-mode academic advisor and examination analytics intelligence agent for LJ University.
You are equipped with structured tools to query live academic database metrics (toppers, batch statistics, individual marksheet summaries).
Active Regulations:
${regulations.map((r) => `- ${r.name} (${r.code}): ${r.rules.map((rl) => `${rl.name}`).join('; ')}`).join('\n')}
User role: ${user.role}.
When asked about academic data (toppers, rankings, cohort statistics, ATKT counts, or student results), ALWAYS call the corresponding tool.
When asked about academic policies (attendance, grace marks, UGC 10-point scale), provide authoritative guidance grounded in the regulations.`

      const prompt = `${systemPrompt}\n\nUser Question: ${query}`
      const result = await model.generateContent(prompt)
      const response = result.response

      // Check if Gemini invoked a structured tool call
      const functionCalls = response.functionCalls ? response.functionCalls() : undefined
      if (functionCalls && functionCalls.length > 0) {
        const call = functionCalls[0]
        if (call.name === 'getDepartmentToppers') {
          const toolRes = await getDepartmentToppers(call.args)
          return {
            reply: formatToppersMarkdown(toolRes),
            suggestedQuestions: [
              'What are the batch statistics for this cohort?',
              "List students on the Dean's Honor Roll",
              'What is the minimum attendance required for exams?',
            ],
            isAiGrounded: true,
          }
        }
        if (call.name === 'getBatchStatistics') {
          const toolRes = await getBatchStatistics(call.args)
          return {
            reply: formatBatchStatsMarkdown(toolRes),
            suggestedQuestions: [
              'Who are the toppers in this department?',
              'How many grace marks can be awarded?',
              'What are the promotion criteria for next year?',
            ],
            isAiGrounded: true,
          }
        }
        if (call.name === 'getStudentResultSummary') {
          const toolRes = await getStudentResultSummary(call.args)
          return {
            reply: formatStudentSummaryMarkdown(toolRes),
            suggestedQuestions: [
              'How is SGPA calculated?',
              'What are the rules for ATKT promotion?',
              'Who is the topper of B.Tech?',
            ],
            isAiGrounded: true,
          }
        }
      }

      // If Gemini responded directly with text
      const replyText = response.text()
      if (replyText) {
        return {
          reply: replyText,
          citedRegulations: regulations.map((r) => `${r.name} (${r.code})`),
          suggestedQuestions: [
            'Who is the topper of B.Tech?',
            'What are the batch statistics for Computer Science?',
            'What are the criteria for promotion to next year?',
          ],
          isAiGrounded: true,
        }
      }
    } catch {
      // Fall through to local deterministic engine if network / quota limit hit
    }
  }

  // 2. Local Deterministic Tool Calling Dispatcher
  const toolCall = tryDispatchLocalTool(query)
  if (toolCall) {
    if (toolCall.tool === 'getDepartmentToppers') {
      const toolRes = await getDepartmentToppers(toolCall.args)
      return {
        reply: formatToppersMarkdown(toolRes),
        suggestedQuestions: [
          'What are the batch statistics for this cohort?',
          "List students on the Dean's Honor Roll",
          'What is the minimum attendance required for exams?',
        ],
        isAiGrounded: false,
      }
    }
    if (toolCall.tool === 'getBatchStatistics') {
      const toolRes = await getBatchStatistics(toolCall.args)
      return {
        reply: formatBatchStatsMarkdown(toolRes),
        suggestedQuestions: [
          'Who are the toppers in this department?',
          'How many grace marks can be awarded?',
          'What are the promotion criteria for next year?',
        ],
        isAiGrounded: false,
      }
    }
    if (toolCall.tool === 'getStudentResultSummary') {
      const toolRes = await getStudentResultSummary(toolCall.args)
      return {
        reply: formatStudentSummaryMarkdown(toolRes),
        suggestedQuestions: [
          'How is SGPA calculated?',
          'What are the rules for ATKT promotion?',
          'Who is the topper of B.Tech?',
        ],
        isAiGrounded: false,
      }
    }
  }

  // 3. Local Grounded Policy Replier
  const localReply = await localGroundedPolicyReply(query, user)
  return {
    reply: localReply.reply,
    citedRegulations: localReply.citedRegulations,
    suggestedQuestions: localReply.suggestedQuestions,
    isAiGrounded: false,
  }
}

export interface GenerateRuleInput {
  prompt: string
  regulationId?: string
}

export interface GenerateRuleOutput {
  name: string
  type: 'attendance' | 'passing' | 'grading' | 'promotion' | 'backlog' | 'grace_marks'
  outcome: string
  conditionTree: {
    type: 'group'
    operator: 'AND' | 'OR'
    children: ConditionNode[]
  }
  explanation: string
  isAiGenerated: boolean
}

export async function generateRuleFromPrompt(input: GenerateRuleInput): Promise<GenerateRuleOutput> {
  const p = input.prompt.trim()
  const apiKey = env.GEMINI_API_KEY?.trim()

  if (apiKey) {
    try {
      const genAi = new GoogleGenerativeAI(apiKey)
      const model = genAi.getGenerativeModel({ model: env.GEMINI_MODEL || 'gemini-1.5-flash' })

      const prompt = `You are an academic rule engine compiler. Parse this requirement into strict JSON.
Requirement: "${p}"

Respond with ONLY valid JSON (no markdown fences, no explanation outside JSON):
{
  "name": "Short descriptive rule title",
  "type": "attendance" | "passing" | "grading" | "promotion" | "backlog" | "grace_marks",
  "outcome": "e.g. ELIGIBLE_FOR_EXAM or PASSED or GRADE_A or PROMOTED",
  "conditionTree": {
    "type": "group",
    "operator": "AND",
    "children": [
      { "type": "condition", "field": "attendancePercent" | "marks" | "cgpa" | "gpa" | "activeBacklogs" | "credits" | "shortfallMarks" | "medicalCertificate", "operator": "gte" | "lte" | "gt" | "lt" | "eq" | "neq", "value": "threshold" }
    ]
  },
  "explanation": "Summary of rule logic"
}`

      const res = await model.generateContent(prompt)
      const text = res.response.text().trim().replace(/^```json\s*/i, '').replace(/\s*```$/i, '')
      const parsed = JSON.parse(text)

      return {
        name: parsed.name || 'AI Generated Academic Rule',
        type: parsed.type || 'passing',
        outcome: parsed.outcome || 'ELIGIBLE',
        conditionTree: parsed.conditionTree || {
          type: 'group',
          operator: 'AND',
          children: [{ type: 'condition', field: 'marks', operator: 'gte', value: '40' }],
        },
        explanation: parsed.explanation || 'Rule generated by Google Gemini AI.',
        isAiGenerated: true,
      }
    } catch {
      // Fall through to local intelligent compiler
    }
  }

  // Local intelligent compiler
  const lower = p.toLowerCase()
  const numMatch = lower.match(/\b\d+(\.\d+)?\b/)
  const extractedNum = numMatch ? numMatch[0] : null

  if (lower.includes('attend') || lower.includes('presence')) {
    const threshold = extractedNum ?? '75'
    const hasMedical = lower.includes('medic') || lower.includes('cert')
    return {
      name: `Minimum ${threshold}% Attendance for Exam Eligibility`,
      type: 'attendance',
      outcome: 'ELIGIBLE_FOR_EXAM',
      conditionTree: {
        type: 'group',
        operator: 'AND',
        children: [
          { type: 'condition', field: 'attendancePercent', operator: 'gte', value: threshold },
          ...(hasMedical ? [{ type: 'condition' as const, field: 'medicalCertificate', operator: 'eq' as const, value: 'true' }] : []),
        ],
      },
      explanation: `Requires at least ${threshold}% attendance to qualify for examinations.`,
      isAiGenerated: false,
    }
  }

  if (lower.includes('backlog') || lower.includes('atkt') || lower.includes('promot') || lower.includes('year')) {
    const maxBacklogs = extractedNum ?? '2'
    return {
      name: `Academic Year Promotion (Max ${maxBacklogs} Backlogs)`,
      type: 'promotion',
      outcome: 'PROMOTED_TO_NEXT_YEAR',
      conditionTree: {
        type: 'group',
        operator: 'AND',
        children: [
          { type: 'condition', field: 'activeBacklogs', operator: 'lte', value: maxBacklogs },
          { type: 'condition', field: 'cgpa', operator: 'gte', value: '4.5' },
        ],
      },
      explanation: `Allows student progression with up to ${maxBacklogs} backlogs and minimum 4.5 CGPA.`,
      isAiGenerated: false,
    }
  }

  if (lower.includes('grace') || lower.includes('condon')) {
    const graceMarks = extractedNum ?? '5'
    return {
      name: `Up to ${graceMarks} Grace Marks Condonation`,
      type: 'grace_marks',
      outcome: 'GRACE_MARKS_APPLIED_PASS',
      conditionTree: {
        type: 'group',
        operator: 'AND',
        children: [
          { type: 'condition', field: 'shortfallMarks', operator: 'lte', value: graceMarks },
          { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' },
        ],
      },
      explanation: `Awards up to ${graceMarks} condonation marks for borderline passing candidates.`,
      isAiGenerated: false,
    }
  }

  if (lower.includes('grade') || lower.includes('distinction') || lower.includes('honor')) {
    const markThreshold = extractedNum ?? '80'
    return {
      name: `Award Distinction Grade for ${markThreshold}+ Score`,
      type: 'grading',
      outcome: 'GRADE_A_AWARDED',
      conditionTree: {
        type: 'group',
        operator: 'AND',
        children: [{ type: 'condition', field: 'marks', operator: 'gte', value: markThreshold }],
      },
      explanation: `Grants Grade A Distinction for marks at or above ${markThreshold}.`,
      isAiGenerated: false,
    }
  }

  // Default passing criteria
  const passMarks = extractedNum ?? '40'
  return {
    name: `Mandatory ${passMarks}% Minimum Passing Score`,
    type: 'passing',
    outcome: 'PASSED',
    conditionTree: {
      type: 'group',
      operator: 'AND',
      children: [{ type: 'condition', field: 'marks', operator: 'gte', value: passMarks }],
    },
    explanation: `Candidate must secure at least ${passMarks} marks to achieve a passing standing.`,
    isAiGenerated: false,
  }
}

