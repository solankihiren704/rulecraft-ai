import { describe, it, expect, beforeEach } from 'vitest'
import { toDnf, clearDnfCache, getDnfCacheSize } from '../src/rule-engine/conflicts'
import type { ConditionNode } from '../src/rule-engine/types'

describe('Condition Tree DNF Cache & Parser', () => {
  beforeEach(() => {
    clearDnfCache()
  })

  it('populates and hits the DNF cache on repeated calls with identical tree', () => {
    const tree: ConditionNode = {
      type: 'group',
      operator: 'AND',
      children: [
        { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' },
        { type: 'condition', field: 'cgpa', operator: 'gte', value: '5.0' },
      ],
    }

    expect(getDnfCacheSize()).toBe(0)
    const dnf1 = toDnf(tree)
    expect(getDnfCacheSize()).toBe(3) // 2 leaves + 1 group

    const dnf2 = toDnf(tree)
    expect(getDnfCacheSize()).toBe(3) // No new cache entries added (cache hit)
    expect(dnf1).toEqual(dnf2)
  })

  it('correctly handles deeply nested condition groups', () => {
    const complexTree: ConditionNode = {
      type: 'group',
      operator: 'OR',
      children: [
        {
          type: 'group',
          operator: 'AND',
          children: [
            { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '80' },
            { type: 'condition', field: 'medicalCondonation', operator: 'eq', value: 'false' },
          ],
        },
        {
          type: 'group',
          operator: 'AND',
          children: [
            { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '65' },
            { type: 'condition', field: 'medicalCondonation', operator: 'eq', value: 'true' },
          ],
        },
      ],
    }

    const clauses = toDnf(complexTree)
    expect(clauses.length).toBe(2)
    expect(clauses[0].length).toBe(2)
    expect(clauses[1].length).toBe(2)
  })
})
