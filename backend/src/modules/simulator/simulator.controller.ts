import type { Request, Response } from 'express'
import { ApiError } from '@/middleware/errorHandler'
import { created, ok } from '@/utils/apiResponse'
import * as service from './simulator.service'
import { batchQueue } from './simulator.queue'

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Authentication required')
  return req.user
}

export async function run(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.run(req.body, user)
  return created(res, data)
}

export async function history(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.history(req.query as never, user)
  return ok(res, data)
}

export async function batch(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.runBatch(req.body, user)
  return ok(res, data)
}

export async function createBatchJob(req: Request, res: Response) {
  const user = requireUser(req)
  const job = batchQueue.enqueue(req.body, user)
  return created(res, job)
}

export async function getBatchJob(req: Request, res: Response) {
  const user = requireUser(req)
  const job = batchQueue.getJob(req.params.id as string)
  if (!job) throw new ApiError(404, 'Batch simulation job not found')
  if (user.role === 'student' && job.submittedById !== user.id) {
    throw new ApiError(403, 'Access denied to this batch job')
  }
  return ok(res, job)
}

export async function listBatchJobs(req: Request, res: Response) {
  const user = requireUser(req)
  const jobs = batchQueue.listJobs(user)
  return ok(res, jobs)
}

export async function streamBatchJobProgress(req: Request, res: Response) {
  const user = requireUser(req)
  const jobId = req.params.id as string
  const job = batchQueue.getJob(jobId)
  if (!job) throw new ApiError(404, 'Batch simulation job not found')
  if (user.role === 'student' && job.submittedById !== user.id) {
    throw new ApiError(403, 'Access denied to this batch job')
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  res.write(`data: ${JSON.stringify(job)}\n\n`)

  if (job.status === 'completed' || job.status === 'failed') {
    res.end()
    return
  }

  const listener = (updatedJob: unknown) => {
    res.write(`data: ${JSON.stringify(updatedJob)}\n\n`)
    const j = updatedJob as { status: string }
    if (j.status === 'completed' || j.status === 'failed') {
      batchQueue.off(`progress:${jobId}`, listener)
      res.end()
    }
  }

  batchQueue.on(`progress:${jobId}`, listener)

  req.on('close', () => {
    batchQueue.off(`progress:${jobId}`, listener)
  })
}
