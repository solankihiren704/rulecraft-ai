import { Router, type Request, type Response } from 'express'
import { authenticate } from '@/middleware/authenticate'
import { ApiError } from '@/middleware/errorHandler'
import { askAiAssistant, generateRuleFromPrompt } from './ai.service'

export const aiRouter = Router()

aiRouter.use(authenticate)

aiRouter.post('/chat', async (req: Request, res: Response) => {
  const { message, history, route } = req.body

  if (!message || typeof message !== 'string' || !message.trim()) {
    throw new ApiError(400, 'Message is required.')
  }

  const result = await askAiAssistant(
    {
      message: message.trim(),
      history,
      route,
    },
    req.user!,
  )

  res.json({
    success: true,
    data: result,
  })
})

aiRouter.post('/generate-rule', async (req: Request, res: Response) => {
  const { prompt, regulationId } = req.body

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    throw new ApiError(400, 'Natural language rule prompt is required.')
  }

  const result = await generateRuleFromPrompt({
    prompt: prompt.trim(),
    regulationId,
  })

  res.json({
    success: true,
    data: result,
  })
})

