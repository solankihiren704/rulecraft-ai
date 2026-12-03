import { describe, it, expect } from 'vitest'
import { computeRuleSetFingerprint, generateAttestationSignature } from '../src/utils/crypto'

describe('Cryptographic Attestation Utilities', () => {
  it('computes identical SHA-256 fingerprint regardless of input rule array order', () => {
    const rulesA = [
      { name: 'Min Attendance', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'attendance', operator: 'gte', value: '75' } },
      { name: 'Max Backlogs', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'backlogs', operator: 'lte', value: '2' } },
    ]

    const rulesB = [
      { name: 'Max Backlogs', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'backlogs', operator: 'lte', value: '2' } },
      { name: 'Min Attendance', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'attendance', operator: 'gte', value: '75' } },
    ]

    const hashA = computeRuleSetFingerprint(rulesA)
    const hashB = computeRuleSetFingerprint(rulesB)

    expect(hashA).toHaveLength(64)
    expect(hashA).toBe(hashB)
  })

  it('produces different hashes when conditions differ', () => {
    const rulesA = [
      { name: 'Min Attendance', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'attendance', operator: 'gte', value: '75' } },
    ]
    const rulesB = [
      { name: 'Min Attendance', outcome: 'Eligible', conditionTree: { type: 'condition', field: 'attendance', operator: 'gte', value: '80' } },
    ]

    expect(computeRuleSetFingerprint(rulesA)).not.toBe(computeRuleSetFingerprint(rulesB))
  })

  it('generates reproducible HMAC attestation signature', () => {
    const sig1 = generateAttestationSignature({ studentId: 'STU001', outcome: 'eligible' }, 'test-secret')
    const sig2 = generateAttestationSignature({ studentId: 'STU001', outcome: 'eligible' }, 'test-secret')
    const sigDifferent = generateAttestationSignature({ studentId: 'STU002', outcome: 'eligible' }, 'test-secret')

    expect(sig1).toHaveLength(64)
    expect(sig1).toBe(sig2)
    expect(sig1).not.toBe(sigDifferent)
  })
})
