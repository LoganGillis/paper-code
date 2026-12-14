import { describe, expect, it } from 'vitest'
import { specTypes } from '@/lib/page-specs'

describe('specTypes', () => {
  it('reads the call around a string', () => {
    const source = 'const t = $csv("Orders")\nconst j = $json(\'Data\')\nimport x from "Data"'
    expect(specTypes(source, source.indexOf('Orders') + 2)).toEqual(['csv'])
    expect(specTypes(source, source.indexOf("'Data'"))).toEqual(['json'])
    expect(specTypes(source, source.lastIndexOf('Data'))).toBeUndefined()
  })
})
