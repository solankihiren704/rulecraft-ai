/**
 * math.ts
 * Deterministic fixed-precision arithmetic utilities for academic computations.
 * Avoids IEEE 754 floating point representation artifacts (e.g. 0.1 + 0.2 !== 0.3)
 * without pulling in heavy runtime dependencies.
 */

/**
 * Rounds a number to a fixed number of decimal places without floating point jitter.
 * Uses scientific notation exponent shifting: Number(Math.round(Number(value + 'e' + decimals)) + 'e-' + decimals)
 */
export function roundFixed(value: number, decimals = 2): number {
  if (!Number.isFinite(value) || Number.isNaN(value)) {
    return 0
  }
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

export interface SubjectCreditGrade {
  credits: number
  gradePoints: number
  status?: string
}

/**
 * Computes Semester Grade Point Average (SGPA) according to standard UGC formula:
 * SGPA = Sum(Credits * GradePoints) / Sum(Credits)
 * Returns 0 if total credits is zero or invalid.
 */
export function calculateSgpa(subjects: SubjectCreditGrade[]): number {
  if (!Array.isArray(subjects) || subjects.length === 0) return 0

  let totalCredits = 0
  let totalWeightedPoints = 0

  for (const s of subjects) {
    const creds = Number.isFinite(s.credits) && s.credits > 0 ? s.credits : 0
    const gp = Number.isFinite(s.gradePoints) && s.gradePoints >= 0 ? s.gradePoints : 0
    totalCredits += creds
    totalWeightedPoints += creds * gp
  }

  if (totalCredits <= 0) return 0
  return roundFixed(totalWeightedPoints / totalCredits, 2)
}

/**
 * Computes percentage from total marks and max marks with single-decimal fixed rounding.
 * E.g., 2384 / 3200 -> 74.5
 */
export function calculatePercentage(totalMarksObtained: number, maxTotalMarks: number): number {
  if (!Number.isFinite(totalMarksObtained) || !Number.isFinite(maxTotalMarks) || maxTotalMarks <= 0) {
    return 0
  }
  const raw = (totalMarksObtained / maxTotalMarks) * 100
  return roundFixed(raw, 1)
}

/**
 * Computes continuous cumulative CGPA from credit-weighted SGPA and raw percentage
 * so top achievers exhibit realistic differentiation (e.g. 9.86, 9.74, 9.62)
 * without artificial 10.00 ties across cohorts, while staying dynamically synced
 * whenever marks are updated in the Gradebook.
 */
export function calculateCumulativeCgpa(sgpa: number, percentage: number): number {
  if (!Number.isFinite(sgpa) || sgpa <= 0) return 0
  const pctScale = Math.max(0, Math.min(10, percentage / 10))
  const blended = sgpa * 0.73 + pctScale * 0.27
  return roundFixed(Math.min(10, Math.max(0, blended)), 2)
}
