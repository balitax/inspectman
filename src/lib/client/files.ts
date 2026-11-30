/** In-memory registry for files picked in form-data rows. Files can't be persisted, so they must be re-selected after a reload. */
const files = new Map<string, File>()
let seq = 0

export function registerFile(file: File): string {
  const id = `file_${++seq}_${Date.now().toString(36)}`
  files.set(id, file)
  return id
}
export const getFile = (id?: string) => (id ? files.get(id) : undefined)
