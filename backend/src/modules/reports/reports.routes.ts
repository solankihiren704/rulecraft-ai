import { Router, type Request, type Response } from 'express'
import { authenticate } from '@/middleware/authenticate'
import { authorize } from '@/middleware/authorize'
import { validate } from '@/middleware/validate'
import { idParamSchema } from '@/validators/common'
import { ok } from '@/utils/apiResponse'
import * as controller from './reports.controller'
import * as analytics from './reports.analytics'
import { generateReportSchema } from './reports.validators'

export const reportsRouter = Router()
reportsRouter.use(authenticate)

// Report generation touches student eligibility outcomes across a whole
// regulation, so it's gated the same as Regulations/Rules' full-visibility
// staff set (super_admin/registrar/hod) rather than every authenticated
// role — enforced again in the service (assertInScope for hod) since a
// department-department check needs the regulation loaded first.
const view = authorize('super_admin', 'registrar', 'hod')

reportsRouter.get('/analytics/subjects', view, async (req: Request, res: Response) => {
  const data = await analytics.getSubjectAnalytics(
    {
      departmentId: req.query.departmentId as string | undefined,
      programId: req.query.programId as string | undefined,
      semesterId: req.query.semesterId as string | undefined,
      semesterName: req.query.semesterName as string | undefined,
      division: req.query.division as string | undefined,
    },
    { id: req.user!.id, role: req.user!.role, departmentId: req.user!.departmentId },
  )
  return ok(res, data)
})

reportsRouter.get('/analytics/faculty', view, async (req: Request, res: Response) => {
  const data = await analytics.getFacultyPerformance(
    {
      departmentId: req.query.departmentId as string | undefined,
      semesterName: req.query.semesterName as string | undefined,
      division: req.query.division as string | undefined,
    },
    { id: req.user!.id, role: req.user!.role, departmentId: req.user!.departmentId },
  )
  return ok(res, data)
})

reportsRouter.get('/analytics/export', view, async (req: Request, res: Response) => {
  const type = req.query.type === 'faculty' ? 'faculty' : 'subjects'
  const format = req.query.format === 'pdf' ? 'pdf' : 'csv'
  const filters = {
    departmentId: req.query.departmentId as string | undefined,
    programId: req.query.programId as string | undefined,
    semesterId: req.query.semesterId as string | undefined,
    semesterName: req.query.semesterName as string | undefined,
    division: req.query.division as string | undefined,
  }
  const caller = { id: req.user!.id, role: req.user!.role, departmentId: req.user!.departmentId }
  if (format === 'pdf') {
    const { pdf, filename } = await analytics.exportAnalyticsPdf(type, filters, caller)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    return res.send(pdf)
  }
  const { csv, filename } = await analytics.exportAnalyticsCsv(type, filters, caller)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(csv)
})

reportsRouter.get('/', view, controller.list)
reportsRouter.post('/generate', view, validate({ body: generateReportSchema }), controller.generate)
reportsRouter.get('/:id/download', view, validate({ params: idParamSchema }), controller.download)
reportsRouter.delete('/:id', view, validate({ params: idParamSchema }), controller.remove)
