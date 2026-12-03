import type { Request, Response } from 'express'
import { prisma } from '@/config/prisma'
import { ApiError } from '@/middleware/errorHandler'
import { created, noContent, ok } from '@/utils/apiResponse'
import * as service from './students.service'
import { parseImportWorkbook } from './students.import'
import type { BatchResultPdfInput, ExportStudentsInput, ImportTemplateQuery } from './students.validators'

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, 'Authentication required')
  return req.user
}

// Only the export handler needs the caller's display name (baked into the
// generated file itself) — the JWT payload only carries id/role/departmentId,
// so this is fetched once here rather than widening the access token.
async function requireUserWithName(req: Request) {
  const authUser = requireUser(req)
  const dbUser = await prisma.user.findUnique({ where: { id: authUser.id }, select: { name: true } })
  return { ...authUser, name: dbUser?.name ?? 'Unknown' }
}

export async function list(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.list(req.query as never, user)
  return ok(res, data)
}

export async function getById(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.getById(req.params.id as string, user)
  return ok(res, data)
}

export async function create(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.create(req.body, user)
  return created(res, data)
}

export async function update(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.update(req.params.id as string, req.body, user)
  return ok(res, data)
}

export async function remove(req: Request, res: Response) {
  const user = requireUser(req)
  await service.remove(req.params.id as string, user)
  return noContent(res)
}

export async function importTemplate(req: Request, res: Response) {
  const query = req.query as unknown as ImportTemplateQuery
  const { buffer, filename } = await service.buildTemplate(query)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(buffer)
}

export async function importStudents(req: Request, res: Response) {
  if (!req.file) throw new ApiError(400, 'Attach a .xlsx or .csv file to import.')
  const parsed = await parseImportWorkbook(req.file.buffer, req.file.originalname)
  const autoProvision = req.body?.autoProvision !== 'false'
  const summary = await service.importStudents(parsed, { autoProvision })
  return ok(res, summary)
}

export async function exportSelected(req: Request, res: Response) {
  const user = await requireUserWithName(req)
  const input = req.body as ExportStudentsInput
  const { buffer, filename, contentType } = await service.exportSelected(input, user)
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(buffer)
}

export async function getResult(req: Request, res: Response) {
  const user = requireUser(req)
  const data = await service.getResult(req.params.id as string, user)
  return ok(res, data)
}

export async function downloadResultPdf(req: Request, res: Response) {
  const user = requireUser(req)
  const { buffer, filename, contentType } = await service.buildResultPdf(req.params.id as string, user)
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(buffer)
}

export async function downloadBatchResultPdf(req: Request, res: Response) {
  const user = requireUser(req)
  const { studentIds } = req.body as BatchResultPdfInput
  const { buffer, filename, contentType } = await service.buildBatchResultPdf(studentIds, user)
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(buffer)
}

export async function exportCredentials(req: Request, res: Response) {
  const user = requireUser(req)
  const { buffer, filename } = await service.buildCredentialsFile(req.body ?? {}, user)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.send(buffer)
}

export async function resetPassword(req: Request, res: Response) {
  const user = requireUser(req)
  const result = await service.resetPassword(req.params.id as string, user)
  return ok(res, result)
}

