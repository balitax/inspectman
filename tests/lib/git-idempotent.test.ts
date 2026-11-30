import { describe, expect, it } from 'vitest'
import { collectionToFiles, filesToCollection } from '@/lib/git/format'
import { defaultCollections } from '@/data/default-workspace'

describe('git format is idempotent (needed for accurate sync status)', () => {
  it('collection → files → collection → files gives identical text', () => {
    for (const c of defaultCollections()) {
      const once = collectionToFiles(c)
      const twice = collectionToFiles(filesToCollection(once))
      expect(twice).toEqual(once)
    }
  })
})
