import { describe, it, expect } from 'vitest'
import { roundFixed, calculateSgpa, calculatePercentage } from '../src/utils/math'

describe('Math & Fixed-Precision Utilities', () => {
  it('correctly rounds without IEEE 754 floating point representation artifacts', () => {
    expect(roundFixed(1.005, 2)).toBe(1.01)
    expect(roundFixed(7.991, 2)).toBe(7.99)
    expect(roundFixed(7.995, 2)).toBe(8)
    expect(roundFixed(NaN)).toBe(0)
    expect(roundFixed(Infinity)).toBe(0)
  })

  it('calculates SGPA accurately matching UGC 10-point scale guidelines', () => {
    // Standard Semester: 4 subjects of 4 credits each with grades 10, 9, 8, 7
    // Total credits = 16, weighted = 4*10 + 4*9 + 4*8 + 4*7 = 40 + 36 + 32 + 28 = 136
    // SGPA = 136 / 16 = 8.5
    const subjects = [
      { credits: 4, gradePoints: 10 },
      { credits: 4, gradePoints: 9 },
      { credits: 4, gradePoints: 8 },
      { credits: 4, gradePoints: 7 },
    ]
    expect(calculateSgpa(subjects)).toBe(8.5)
  })

  it('safely handles zero or empty credits without throwing or returning NaN', () => {
    expect(calculateSgpa([])).toBe(0)
    expect(calculateSgpa([{ credits: 0, gradePoints: 10 }])).toBe(0)
    expect(calculateSgpa([{ credits: -4, gradePoints: 10 }])).toBe(0)
  })

  it('calculates single-decimal percentage with exact rounding', () => {
    expect(calculatePercentage(2384, 3200)).toBe(74.5)
    expect(calculatePercentage(85, 100)).toBe(85)
    expect(calculatePercentage(0, 100)).toBe(0)
    expect(calculatePercentage(100, 0)).toBe(0)
  })
})
