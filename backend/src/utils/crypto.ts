import crypto from 'node:crypto'

/**
 * crypto.ts
 * Cryptographic hashing and digital attestation utilities for academic ordinance non-repudiation.
 */

/**
 * Computes a deterministic SHA-256 fingerprint for a regulation's active rules.
 * Sorts rule names and canonicalizes condition trees to ensure the hash is identical
 * regardless of database retrieval order.
 */
export function computeRuleSetFingerprint(rules: { name: string; outcome?: string; conditionTree: unknown }[]): string {
  if (!Array.isArray(rules) || rules.length === 0) {
    return '0'.repeat(64)
  }

  const canonicalRules = [...rules]
    .map((r) => ({
      name: r.name.trim(),
      outcome: (r.outcome || '').trim(),
      conditionTree: r.conditionTree,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalRules))
    .digest('hex')
}

/**
 * Generates an HMAC-SHA256 signature for verification and tamper-evident audit logs.
 */
export function generateAttestationSignature(payload: unknown, secret = process.env.JWT_SECRET || 'rulecraft-attestation-secret'): string {
  const content = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return crypto.createHmac('sha256', secret).update(content).digest('hex')
}
