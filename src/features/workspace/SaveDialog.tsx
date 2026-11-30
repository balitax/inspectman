import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { tabTitle } from './TabsBar'

const NEW = '__new__'

function Form({ tabId, onDone, onSaved }: { tabId: string; onDone: () => void; onSaved?: () => void }) {
  const { tabs, collections, saveTab, createCollection } = useWorkspaceStore()
  const tab = tabs.find((t) => t.draft.id === tabId)
  const [name, setName] = useState(tab?.draft.name || (tab ? tabTitle(tab) : ''))
  const [col, setCol] = useState(collections[0]?.id ?? NEW)
  const [newName, setNewName] = useState('My collection')
  if (!tab) return null
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const id = col === NEW ? createCollection(newName.trim() || 'My collection').id : col
    saveTab(tabId, id, name.trim() || 'Untitled request')
    onSaved?.()
    onDone()
  }
  return (
    <form id="save-form" onSubmit={submit} className="space-y-4">
      <Field label="Request name">{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Save to collection">{(id) => (
        <Select id={id} className="w-full" value={col} onChange={(e) => setCol(e.target.value)}>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value={NEW}>+ New collection…</option>
        </Select>
      )}</Field>
      {col === NEW && <Field label="Collection name">{(id) => <Input id={id} value={newName} onChange={(e) => setNewName(e.target.value)} />}</Field>}
    </form>
  )
}

export function SaveDialog({ tabId, onClose, onSaved }: { tabId: string | null; onClose: () => void; onSaved?: () => void }) {
  return (
    <Dialog open={tabId !== null} onClose={onClose} title="Save request" className="w-[min(440px,calc(100vw-24px))]"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="save-form">Save</Button></>}>
      {tabId && <Form tabId={tabId} onDone={onClose} onSaved={onSaved} />}
    </Dialog>
  )
}
