/**
 * results.ranks.cache.ts
 * Standalone in-memory snapshot cache for University Rank List calculations.
 * Kept in its own module with zero service imports so gradebook, student,
 * and ranking services can invalidate or read it without circular dependencies.
 */

export interface CachedCohortSnapshot<T = unknown> {
  computedAt: string
  items: T[]
}

let cachedCohort: CachedCohortSnapshot | null = null
let inFlightBuild: Promise<CachedCohortSnapshot<unknown>> | null = null

export function getCachedRanksCohort<T>(): CachedCohortSnapshot<T> | null {
  return cachedCohort as CachedCohortSnapshot<T> | null
}

export function setCachedRanksCohort<T>(snapshot: CachedCohortSnapshot<T>): void {
  cachedCohort = snapshot
}

export function getInFlightRanksBuild<T>(): Promise<CachedCohortSnapshot<T>> | null {
  return inFlightBuild as Promise<CachedCohortSnapshot<T>> | null
}

export function setInFlightRanksBuild<T>(promise: Promise<CachedCohortSnapshot<T>> | null): void {
  inFlightBuild = promise as Promise<CachedCohortSnapshot<unknown>> | null
}

export function invalidateRankingsCache(): void {
  cachedCohort = null
}
