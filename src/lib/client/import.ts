import { load as yamlLoad } from 'js-yaml'
import { parseOpenApi } from './openapi'
import { parsePostman, type PostmanImport } from './postman'

/** Reads an imported file as JSON, falling back to YAML (OpenAPI specs are often YAML). */
function parseText(text: string): unknown {
  try { return JSON.parse(text) } catch { /* maybe YAML */ }
  try { return yamlLoad(text) } catch (e) { throw new Error(`Could not parse the file as JSON or YAML${e instanceof Error ? `: ${e.message.split('\n')[0]}` : ''}`) }
}

/** Postman Collection v2.x, Postman Environment, OpenAPI 3.x or Swagger 2.0 (JSON or YAML). */
export function parseImportFile(text: string): PostmanImport {
  const doc = parseText(text) as Record<string, unknown> | null
  if (!doc || typeof doc !== 'object') throw new Error('The file is empty or not a supported format.')
  if ('openapi' in doc || 'swagger' in doc) return { kind: 'collection', ...parseOpenApi(doc) }
  return parsePostman(doc)
}
