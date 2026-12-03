import { EventEmitter } from 'node:events'
import crypto from 'node:crypto'
import type { Role } from '@/types'
import type { BatchSimulationInput } from './simulator.validators'
import type { BatchSimulationSummary } from './simulator.service'
import { runBatch } from './simulator.service'
import { logger } from '@/utils/logger'

export type BatchJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'

export interface CurrentUser {
  id: string
  role: Role
  departmentId: string | null
}

export interface BatchJob {
  id: string
  status: BatchJobStatus
  progress: number
  regulationId: string
  totalStudents: number
  processedStudents: number
  submittedAt: string
  startedAt?: string
  completedAt?: string
  submittedById: string
  summary?: BatchSimulationSummary
  error?: string
}

class BatchQueueManager extends EventEmitter {
  private jobs = new Map<string, BatchJob>()
  private isProcessing = false
  private queue: string[] = []
  private jobInputs = new Map<string, { input: BatchSimulationInput; user: CurrentUser }>()

  public enqueue(input: BatchSimulationInput, user: CurrentUser): BatchJob {
    const id = `job_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`
    const job: BatchJob = {
      id,
      status: 'queued',
      progress: 0,
      regulationId: input.regulationId,
      totalStudents: input.studentIds.length,
      processedStudents: 0,
      submittedAt: new Date().toISOString(),
      submittedById: user.id,
    }

    this.jobs.set(id, job)
    this.jobInputs.set(id, { input, user })
    this.queue.push(id)

    // Trigger queue processing asynchronously
    setImmediate(() => this.processNext())

    return job
  }

  public getJob(id: string): BatchJob | null {
    return this.jobs.get(id) || null
  }

  public listJobs(user: CurrentUser): BatchJob[] {
    const all = Array.from(this.jobs.values())
    if (user.role === 'student') {
      return all.filter((j) => j.submittedById === user.id)
    }
    return all.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()).slice(0, 50)
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) return

    const jobId = this.queue.shift()
    if (!jobId) return

    const job = this.jobs.get(jobId)
    const payload = this.jobInputs.get(jobId)

    if (!job || !payload) {
      this.jobInputs.delete(jobId)
      return this.processNext()
    }

    this.isProcessing = true
    job.status = 'processing'
    job.startedAt = new Date().toISOString()
    job.progress = 10
    this.emitProgress(job)

    try {
      logger.info(`[BatchQueue] Processing job ${jobId} for regulation ${job.regulationId} (${job.totalStudents} students)`)
      
      // Run batch execution through the optimized service layer
      const summary = await runBatch(payload.input, payload.user, (processed, total) => {
        job.processedStudents = processed
        job.progress = Math.min(95, Math.round((processed / total) * 90) + 5)
        this.emitProgress(job)
      })

      job.status = 'completed'
      job.progress = 100
      job.processedStudents = job.totalStudents
      job.completedAt = new Date().toISOString()
      job.summary = summary
      this.emitProgress(job)
      logger.info(`[BatchQueue] Completed job ${jobId} successfully (${summary.succeeded}/${summary.totalStudents} succeeded)`)
    } catch (err) {
      job.status = 'failed'
      job.completedAt = new Date().toISOString()
      job.error = err instanceof Error ? err.message : 'Batch simulation encountered an unhandled error'
      this.emitProgress(job)
      logger.error(`[BatchQueue] Failed job ${jobId}: ${job.error}`)
    } finally {
      this.isProcessing = false
      this.jobInputs.delete(jobId)
      // Process next in queue
      setImmediate(() => this.processNext())
    }
  }

  private emitProgress(job: BatchJob): void {
    this.emit(`progress:${job.id}`, job)
    this.emit('job-updated', job)
  }
}

export const batchQueue = new BatchQueueManager()
