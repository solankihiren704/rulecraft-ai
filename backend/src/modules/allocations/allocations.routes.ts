import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { authenticate } from '@/middleware/authenticate'
import { authorize } from '@/middleware/authorize'
import { validate } from '@/middleware/validate'
import { idParamSchema } from '@/validators/common'
import { ok, noContent } from '@/utils/apiResponse'
import * as service from './allocations.service'

export const allocationsRouter = Router()
allocationsRouter.use(authenticate)

const view = authorize('super_admin', 'registrar', 'hod', 'faculty')
const manage = authorize('super_admin', 'registrar', 'hod')

const upsertSchema = z.object({
  subjectId: z.string().uuid('Select a valid subject.'),
  division: z.string().trim().min(1).max(20).default('Div A'),
  facultyId: z.string().uuid('Select a valid faculty member.'),
})

allocationsRouter.get('/', view, async (req: Request, res: Response) => {
  const data = await service.listAllocations(
    {
      departmentId: req.query.departmentId as string | undefined,
      programId: req.query.programId as string | undefined,
      semesterId: req.query.semesterId as string | undefined,
      division: req.query.division as string | undefined,
    },
    req.user!,
  )
  return ok(res, data)
})

allocationsRouter.get('/faculty', view, async (req: Request, res: Response) => {
  const data = await service.listAssignableFaculty(req.query.departmentId as string | undefined, req.user!)
  return ok(res, data)
})

allocationsRouter.put('/', manage, validate({ body: upsertSchema }), async (req: Request, res: Response) => {
  const data = await service.upsertAllocation(req.body, req.user!)
  return ok(res, data)
})

allocationsRouter.delete('/:id', manage, validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  await service.removeAllocation(req.params.id as string, req.user!)
  return noContent(res)
})
