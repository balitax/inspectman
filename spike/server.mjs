// Local servers the spike talks to: an HTTP server (no CORS headers on purpose) and a WebSocket server.
import http from 'node:http'
import { WebSocketServer } from 'ws'

export const HTTP_PORT = 47123
export const WS_PORT = 47124

export async function startServers() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      switch (url.pathname) {
        case '/plain': res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('plain')
        case '/echo': res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ method: req.method, headers: req.headers, body }))
        case '/redirect': res.writeHead(302, { location: '/final' }); return res.end()
        case '/binary': { const b = Buffer.alloc(1000, 7); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length }); return res.end(b) }
        case '/hop1': res.writeHead(302, { location: '/hop2', 'set-cookie': 'hop=1; Path=/' }); return res.end()
        case '/hop2': res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(`cookie:${req.headers.cookie ?? ''}`)
        case '/final': res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('final')
        case '/slow': return void setTimeout(() => { res.writeHead(200); res.end('late') }, 5000)
        case '/setcookie': res.writeHead(200, { 'set-cookie': ['a=1; Path=/', 'b=2; Path=/; HttpOnly'], 'content-type': 'text/plain' }); return res.end('ok')
        case '/sse': {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
          let n = 0
          const t = setInterval(() => { res.write(`event: tick\ndata: ${++n}\n\n`); if (n >= 4) { clearInterval(t); res.end() } }, 150)
          res.on('close', () => clearInterval(t))   // the response closing means the client went away (req 'close' fires as soon as the request body was read)
          return
        }
        default: res.writeHead(404); res.end('nope')
      }
    })
  })
  const wss = new WebSocketServer({ port: WS_PORT, handleProtocols: (protocols) => (protocols.has('chat') ? 'chat' : false) })
  wss.on('connection', (ws, req) => {
    const auth = req.headers.authorization
    if (!auth) { ws.close(4401, 'unauthorized'); return }
    ws.send(JSON.stringify({ handshakeAuthorization: auth, userAgent: req.headers['user-agent'] ?? null, selectedProtocol: ws.protocol || null }))
    ws.on('message', (m) => ws.send(`echo:${m}`))
  })
  await new Promise((r) => server.listen(HTTP_PORT, '127.0.0.1', r))
  return { close: () => new Promise((r) => { wss.close(); server.close(r) }) }
}
