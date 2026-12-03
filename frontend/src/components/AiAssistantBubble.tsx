import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Award, BarChart2, BookOpen, MessageCircle, Send, Sparkles, UserCheck, X } from 'lucide-react'
import { nextId } from '@/services/mockData'
import { useAiAssistant } from '@/contexts/AiAssistantContext'
import { askAi } from '@/api/ai'

const DEFAULT_PROMPTS = [
  'Who is the topper of B.Tech?',
  'What are the batch statistics for Computer Science?',
  'Show certified marksheet for STU2024001',
  'Summarize the Academic Performance Policy in 3 points',
]

const ROUTE_PROMPTS: { prefix: string; prompts: string[] }[] = [
  {
    prefix: '/results',
    prompts: [
      'Who is the topper of B.Tech?',
      "List students on the Dean's Honor Roll",
      'Show certified marksheet for STU2024001',
      'What are the batch statistics for Computer Science?',
    ],
  },
  {
    prefix: '/students',
    prompts: [
      'Show certified marksheet for STU2024001',
      'Who is the topper of B.Tech?',
      'Explain why a student with 4 backlogs is detained',
      'What are the rules for ATKT progression?',
    ],
  },
  {
    prefix: '/regulations',
    prompts: [
      'Summarize the Academic Performance Policy in 3 points',
      'What is the minimum attendance to sit for exams?',
      'How are grace marks awarded for borderline students?',
      'Who is the topper of B.Tech?',
    ],
  },
  {
    prefix: '/gradebook',
    prompts: [
      'What are the batch statistics for Computer Science?',
      'Who is the topper of B.Tech?',
      'How are grades computed on the UGC 10-point scale?',
    ],
  },
  {
    prefix: '/simulator',
    prompts: [
      'What are the rules for ATKT progression?',
      'Draft a rule requiring 75% attendance for exams',
      'Who is the topper of B.Tech?',
    ],
  },
]

function promptsForRoute(pathname: string): string[] {
  return ROUTE_PROMPTS.find((r) => pathname.startsWith(r.prefix))?.prompts ?? DEFAULT_PROMPTS
}

// ============================================================================
// Markdown & Structured Data Renderer
// ============================================================================

function renderInlineText(text: string): ReactNode[] {
  // Regex splitting by bold (**text**) and inline code (`code`)
  const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-indigo-700">
          {part.slice(1, -1)}
        </code>
      )
    }
    return part
  })
}

function FormattedContent({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const rawLines = text.split('\n')
    const parsedBlocks: ({ type: 'table'; headers: string[]; rows: string[][] } | { type: 'header'; level: number; text: string } | { type: 'list'; items: string[] } | { type: 'quote'; text: string } | { type: 'p'; text: string })[] = []

    let currentTable: { headers: string[]; rows: string[][] } | null = null
    let currentList: string[] | null = null

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim()

      // Table detection
      if (line.startsWith('|') && line.endsWith('|')) {
        if (currentList) {
          parsedBlocks.push({ type: 'list', items: currentList })
          currentList = null
        }
        const cells = line
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim())

        // Separator row e.g. | :---: | :--- |
        if (cells.every((c) => /^:?-+:?$/.test(c))) {
          continue
        }

        if (!currentTable) {
          currentTable = { headers: cells, rows: [] }
        } else {
          currentTable.rows.push(cells)
        }
        continue
      } else if (currentTable) {
        parsedBlocks.push({ type: 'table', ...currentTable })
        currentTable = null
      }

      // Empty line
      if (!line) {
        if (currentList) {
          parsedBlocks.push({ type: 'list', items: currentList })
          currentList = null
        }
        continue
      }

      // Heading detection
      if (line.startsWith('### ')) {
        if (currentList) {
          parsedBlocks.push({ type: 'list', items: currentList })
          currentList = null
        }
        parsedBlocks.push({ type: 'header', level: 3, text: line.replace('### ', '') })
        continue
      }
      if (line.startsWith('#### ')) {
        if (currentList) {
          parsedBlocks.push({ type: 'list', items: currentList })
          currentList = null
        }
        parsedBlocks.push({ type: 'header', level: 4, text: line.replace('#### ', '') })
        continue
      }

      // Quote block
      if (line.startsWith('> ')) {
        if (currentList) {
          parsedBlocks.push({ type: 'list', items: currentList })
          currentList = null
        }
        parsedBlocks.push({ type: 'quote', text: line.replace(/^>\s*/, '') })
        continue
      }

      // List item
      if (line.startsWith('• ') || line.startsWith('- ') || line.startsWith('* ')) {
        const itemText = line.replace(/^[•\-\*]\s*/, '')
        if (!currentList) currentList = []
        currentList.push(itemText)
        continue
      }

      // Plain paragraph
      if (currentList) {
        parsedBlocks.push({ type: 'list', items: currentList })
        currentList = null
      }
      parsedBlocks.push({ type: 'p', text: line })
    }

    if (currentTable) parsedBlocks.push({ type: 'table', ...currentTable })
    if (currentList) parsedBlocks.push({ type: 'list', items: currentList })

    return parsedBlocks
  }, [text])

  return (
    <div className="space-y-2 text-[12.5px] leading-relaxed text-slate-800">
      {blocks.map((b, idx) => {
        if (b.type === 'header') {
          return (
            <div key={idx} className="pt-1 font-display font-bold text-slate-900">
              {b.level === 3 ? (
                <div className="text-sm border-b border-slate-200 pb-1">{renderInlineText(b.text)}</div>
              ) : (
                <div className="text-[13px] text-slate-700">{renderInlineText(b.text)}</div>
              )}
            </div>
          )
        }

        if (b.type === 'table') {
          return (
            <div key={idx} className="my-2 overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-2xs">
              <table className="w-full text-left text-[11px] tabular-nums">
                <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    {b.headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                        {renderInlineText(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {b.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/80 transition-colors">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap text-slate-700">
                          {renderInlineText(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }

        if (b.type === 'list') {
          return (
            <ul key={idx} className="my-1.5 space-y-1 pl-1">
              {b.items.map((item, iIdx) => (
                <li key={iIdx} className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{renderInlineText(item)}</span>
                </li>
              ))}
            </ul>
          )
        }

        if (b.type === 'quote') {
          return (
            <div key={idx} className="my-1 rounded-md border-l-2 border-indigo-400 bg-indigo-50/50 px-2.5 py-1.5 text-[11px] italic text-slate-600">
              {renderInlineText(b.text)}
            </div>
          )
        }

        return (
          <p key={idx} className="my-1">
            {renderInlineText(b.text)}
          </p>
        )
      })}
    </div>
  )
}

export default function AiAssistantBubble() {
  const location = useLocation()
  const { open, setOpen, messages, addMessage } = useAiAssistant()
  const [input, setInput] = useState('')
  const [isThinking, setIsThinking] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const suggestedPrompts = useMemo(() => promptsForRoute(location.pathname), [location.pathname])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, isThinking])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [open])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    if (open) window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  async function send(prompt?: string) {
    const text = (prompt ?? input).trim()
    if (!text || isThinking) return
    addMessage({ id: nextId('ai'), role: 'user', content: text, at: new Date().toISOString() })
    setInput('')
    setIsThinking(true)
    try {
      const res = await askAi({ message: text, route: location.pathname })
      addMessage({ id: nextId('ai'), role: 'assistant', content: res.reply, at: new Date().toISOString() })
    } catch {
      addMessage({
        id: nextId('ai'),
        role: 'assistant',
        content: 'I had trouble querying the university database. Please check your network connection and credentials.',
        at: new Date().toISOString(),
      })
    } finally {
      setIsThinking(false)
    }
  }

  return (
    <div className="print:hidden">
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="LJ Result Engine AI assistant"
          className="fixed bottom-24 right-5 z-50 flex h-[min(620px,calc(100vh-130px))] w-[min(480px,calc(100vw-30px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ring-1 ring-black/5"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 bg-[#0a0d14] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/30 border border-indigo-400/30 text-amber-300">
                <Sparkles size={14} />
              </div>
              <div>
                <p className="font-display text-[13px] font-bold leading-none tracking-tight">LJ Result Engine AI</p>
                <p className="mt-1 text-[10px] font-medium leading-none text-emerald-400 flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Academic & Results Intelligence
                </p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>

          {/* Grounding Status Pill */}
          <div role="status" className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-3.5 py-1.5 text-[11px] font-medium text-emerald-800">
            <div className="flex items-center gap-1.5">
              <Award size={13} className="text-emerald-600 shrink-0" />
              <span>Grounded in live university regulations & certified examination results.</span>
            </div>
          </div>

          {/* Quick Capability Tags */}
          <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50/60 px-3 py-1.5 text-[10px] text-slate-500 overflow-x-auto">
            <span className="shrink-0 font-semibold text-slate-700">Capabilities:</span>
            <span className="flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-slate-200/60 shadow-2xs">
              <Award size={10} className="text-amber-500" /> Toppers
            </span>
            <span className="flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-slate-200/60 shadow-2xs">
              <BarChart2 size={10} className="text-indigo-500" /> Cohort Stats
            </span>
            <span className="flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-slate-200/60 shadow-2xs">
              <UserCheck size={10} className="text-emerald-500" /> Marksheets
            </span>
            <span className="flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-slate-200/60 shadow-2xs">
              <BookOpen size={10} className="text-blue-500" /> Regulations
            </span>
          </div>

          {/* Message History */}
          <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto p-4 bg-slate-50/30">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-2xs ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-xs'
                      : 'border border-slate-200 bg-white text-slate-800 rounded-bl-xs'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <p className="mb-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-indigo-600">
                      <Sparkles size={10} /> LJ Result Intelligence
                    </p>
                  )}
                  {m.role === 'user' ? renderInlineText(m.content) : <FormattedContent text={m.content} />}
                </div>
              </div>
            ))}

            {isThinking && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
                  <Sparkles size={13} className="text-indigo-500 animate-spin" />
                  <span className="text-[11px] font-medium text-slate-500">Querying live database & regulations...</span>
                </div>
              </div>
            )}

            {messages.length <= 1 && (
              <div className="pt-2">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Recommended Inquiries</p>
                <div className="flex flex-col gap-1.5">
                  {suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      onClick={() => send(p)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-900"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Prompt Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about regulations, toppers, results, or statistics..."
              className="flex-1 rounded-xl bg-slate-100/80 px-3.5 py-2 text-[13px] text-slate-900 placeholder-slate-400 outline-none transition focus:bg-white focus:ring-2 focus:ring-indigo-500/30 border border-transparent focus:border-indigo-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || isThinking}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}

      {/* Floating Launch Trigger */}
      <button
        onClick={() => setOpen(!open)}
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        aria-expanded={open}
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg transition-all hover:scale-105 hover:bg-indigo-700 hover:shadow-indigo-500/25 active:scale-95"
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
    </div>
  )
}
