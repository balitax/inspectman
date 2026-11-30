import { kv, newDraft } from '@/lib/client/build'
import type { Collection, Environment } from '@/types/workspace'

/** Starter content that works against public, CORS-enabled test APIs. */
export function defaultCollections(): Collection[] {
  const json = (o: unknown) => JSON.stringify(o, null, 2)
  return [{
    id: 'col_examples',
    name: 'Examples',
    requests: [
      newDraft({ id: 'ex_1', name: 'Get a post', method: 'GET', url: '{{baseUrl}}/posts/1' }),
      newDraft({ id: 'ex_2', name: 'List posts by user', method: 'GET', url: '{{baseUrl}}/posts?userId=1', params: [kv('userId', '1')] }),
      newDraft({ id: 'ex_3', name: 'Create a post', method: 'POST', url: '{{baseUrl}}/posts', bodyType: 'json', body: json({ title: 'Hello Inspectman', body: 'Sent from the workspace', userId: 1 }) }),
      newDraft({ id: 'ex_4', name: 'Update a post', method: 'PUT', url: '{{baseUrl}}/posts/1', bodyType: 'json', body: json({ id: 1, title: 'Updated title', body: 'Updated body', userId: 1 }) }),
      newDraft({ id: 'ex_5', name: 'Delete a post', method: 'DELETE', url: '{{baseUrl}}/posts/1' }),
      newDraft({ id: 'ex_6', name: 'Echo headers + bearer auth', method: 'GET', url: 'https://httpbin.org/bearer', auth: { type: 'bearer', token: '{{token}}', username: '', password: '', keyName: 'X-API-Key', keyValue: '' } }),
      newDraft({ id: 'ex_7', name: 'Simulate 500 error', method: 'GET', url: 'https://httpbin.org/status/500' }),
      newDraft({ id: 'ex_8', name: 'Slow response (2s)', method: 'GET', url: 'https://httpbin.org/delay/2' }),
    ],
  }]
}

export function defaultEnvironments(): Environment[] {
  return [{ id: 'env_example', name: 'Example', vars: [kv('baseUrl', 'https://jsonplaceholder.typicode.com'), kv('token', 'demo-token-123')] }]
}
