import { beforeEach, describe, expect, it } from 'vitest'
import { collectionToHtml, collectionToMarkdown } from '@/lib/client/docs'
import { collectionToOpenApi } from '@/lib/client/openapi-export'
import { parseOpenApi } from '@/lib/client/openapi'
import { parsePostman } from '@/lib/client/postman'
import { toPostmanCollection } from '@/lib/client/postman-export'
import { collectionToFiles, filesToCollection } from '@/lib/git/format'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Collection } from '@/types/workspace'
import { draft, setupWorkspace } from '../helpers'

const col = (): Collection => ({
  id: 'c1', name: 'Shop', description: 'The **shop** API.\n\nSecond paragraph <b>x</b>',
  folders: { Users: { description: 'User management' }, 'Users/Admin': { description: 'Admin only' } },
  requests: [
    { ...draft(), id: 'r1', name: 'List users', url: 'https://x.test/users', folder: ['Users'], description: 'Returns a page of users.\nSupports `limit`.' },
    { ...draft(), id: 'r2', name: 'Ban', method: 'POST', url: 'https://x.test/ban', folder: ['Users', 'Admin'] },
  ],
})

describe('descriptions in generated docs', () => {
  it('markdown: collection, folder and request descriptions', () => {
    const md = collectionToMarkdown(col(), new Date('2026-01-01'))
    expect(md).toContain('The **shop** API.')
    expect(md).toMatch(/### Users\n\nUser management/)
    expect(md).toMatch(/#### Admin\n\nAdmin only/)
    expect(md).toContain('Returns a page of users.\nSupports `limit`.')
  })
  it('html: escaped, paragraphs, no raw HTML from descriptions', () => {
    const html = collectionToHtml(col(), new Date('2026-01-01'))
    expect(html).toContain('<p class="desc">The **shop** API.</p>')
    expect(html).toContain('Second paragraph &lt;b&gt;x&lt;/b&gt;')
    expect(html).not.toContain('<b>x</b>')
    expect(html).toContain('User management')
    expect(html).toContain('Returns a page of users.<br>Supports `limit`.')
  })
  it('openapi: info, tag and operation descriptions', () => {
    const { spec } = collectionToOpenApi(col())
    expect((spec.info as any).description).toContain('shop')
    expect((spec.tags as any[])).toEqual([{ name: 'Users', description: 'User management' }, { name: 'Users / Admin', description: 'Admin only' }])
    expect((spec.paths as any)['/users'].get.description).toBe('Returns a page of users.\nSupports `limit`.')
    expect((spec.paths as any)['/ban'].post.description).toBeUndefined()
  })
})

describe('descriptions survive import/export and Git sync format', () => {
  it('git format round-trips request, collection and folder docs', () => {
    const back = filesToCollection(collectionToFiles(col()))
    expect(back.description).toBe(col().description)
    expect(back.folders).toEqual(col().folders)
    expect(back.requests[0].description).toBe('Returns a page of users.\nSupports `limit`.')
  })
  it('postman export → import keeps all three', () => {
    const out = toPostmanCollection(col())
    const back = parsePostman(out)
    expect(back.kind === 'collection' && back.collection.description).toBe(col().description)
    if (back.kind !== 'collection') throw new Error()
    expect(back.collection.folders).toEqual(col().folders)
    expect(back.collection.requests.find((r) => r.name === 'List users')?.description).toBe('Returns a page of users.\nSupports `limit`.')
  })
  it('postman import reads {content} descriptions', () => {
    const r = parsePostman({ info: { name: 'P', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: { content: 'About' } }, item: [{ name: 'F', description: 'Folder doc', item: [{ name: 'R', request: { method: 'GET', url: 'https://x.test', description: { content: 'Req doc', type: 'text/markdown' } } }] }] })
    if (r.kind !== 'collection') throw new Error()
    expect(r.collection.description).toBe('About')
    expect(r.collection.folders).toEqual({ F: { description: 'Folder doc' } })
    expect(r.collection.requests[0].description).toBe('Req doc')
  })
  it('openapi import keeps operation, info and tag descriptions', () => {
    const { collection } = parseOpenApi({ openapi: '3.0.0', info: { title: 'A', version: '1', description: 'API doc' }, tags: [{ name: 'pets', description: 'Pet ops' }], paths: { '/p': { get: { summary: 'List', description: 'Lists pets', tags: ['pets'], responses: {} } } } })
    expect(collection.description).toBe('API doc')
    expect(collection.folders).toEqual({ pets: { description: 'Pet ops' } })
    expect(collection.requests[0].description).toBe('Lists pets')
  })
})

describe('folder descriptions in the store', () => {
  beforeEach(() => { const c = col(); setupWorkspace(c.requests, { collection: c }) })
  const folders = () => useWorkspaceStore.getState().collections[0].folders

  it('set / clear', () => {
    const st = useWorkspaceStore.getState()
    st.setFolderDescription('c1', ['Users'], 'New text')
    expect(folders()?.Users.description).toBe('New text')
    st.setFolderDescription('c1', ['Users'], '  ')
    expect(folders()?.Users).toBeUndefined()
    expect(folders()?.['Users/Admin']).toBeDefined()
  })
  it('renaming a folder moves its docs and its sub-folders’ docs', () => {
    useWorkspaceStore.getState().renameFolder('c1', ['Users'], 'People')
    expect(Object.keys(folders() ?? {}).sort()).toEqual(['People', 'People/Admin'])
    expect(folders()?.People.description).toBe('User management')
  })
})
