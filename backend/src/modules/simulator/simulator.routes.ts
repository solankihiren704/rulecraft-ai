import { Router } from 'express'
import { authenticate } from '@/middleware/authenticate'
import { authorize } from '@/middleware/authorize'
import { validate } from '@/middleware/validate'
import * as controller from './simulator.controller'
import { batchSimulationSchema, listHistoryQuerySchema, runSimulationSchema } from './simulator.validators'

export const simulatorRouter = Router()
simulatorRouter.use(authenticate)

// No authorize() gate beyond "authenticated" — every role may run
// simulations, scoped to their own data by simulator.service (students to
// themselves, HOD/Faculty to their department, staff to everything).
simulatorRouter.post('/run', validate({ body: runSimulationSchema }), controller.run)
simulatorRouter.get('/history', validate({ query: listHistoryQuerySchema }), controller.history)

// Batch bulk-operations tool:
// 1. Synchronous endpoint (optimized with batch queries & audit logging)
simulatorRouter.post(
  '/batch',
  authorize('super_admin', 'registrar', 'hod', 'faculty'),
  validate({ body: batchSimulationSchema }),
  controller.batch,
)

// 2. Asynchronous job queue endpoints for large cohorts (>1,000 candidates)
simulatorRouter.post(
  '/batch/jobs',
  authorize('super_admin', 'registrar', 'hod', 'faculty'),
  validate({ body: batchSimulationSchema }),
  controller.createBatchJob,
)

simulatorRouter.get(
  '/batch/jobs',
  authorize('super_admin', 'registrar', 'hod', 'faculty'),
  controller.listBatchJobs,
)

simulatorRouter.get(
  '/batch/jobs/:id',
  authorize('super_admin', 'registrar', 'hod', 'faculty'),
  controller.getBatchJob,
)

simulatorRouter.get(
  '/batch/jobs/:id/stream',
  authorize('super_admin', 'registrar', 'hod', 'faculty'),
  controller.streamBatchJobProgress,
)
