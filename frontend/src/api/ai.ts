import { apiClient } from './client'

export interface AiChatInput {
  message: string
  route?: string
  history?: { role: 'user' | 'assistant'; content: string }[]
}

export interface AiChatResponse {
  reply: string
  suggestedQuestions?: string[]
  citedRegulations?: string[]
  isAiGrounded: boolean
}

export async function askAi(input: AiChatInput): Promise<AiChatResponse> {
  const res = await apiClient.post<{ success: true; data: AiChatResponse }>('/ai/chat', input)
  return res.data.data
}

export interface GeneratedRuleResponse {
  name: string
  type: 'attendance' | 'passing' | 'grading' | 'promotion' | 'backlog' | 'grace_marks'
  outcome: string
  conditionTree: any
  explanation: string
  isAiGenerated: boolean
}

export async function generateRule(prompt: string, regulationId?: string): Promise<GeneratedRuleResponse> {
  const res = await apiClient.post<{ success: true; data: GeneratedRuleResponse }>('/ai/generate-rule', {
    prompt,
    regulationId,
  })
  return res.data.data
}

