// Node is a small gateway: React -> Node -> Python.
// The built-in HTTP module forwards both JSON and PDF uploads unchanged.
import http from 'node:http'

const port = Number(process.env.PORT || 3001)
const pythonPort = Number(process.env.PYTHON_PORT || 8001)
const routes = {
  'GET /api/health': '/health',
  'POST /api/upload': '/upload',
  'POST /api/chat': '/chat',
}

const server = http.createServer((request, response) => {
  const path = routes[`${request.method} ${request.url}`]
  if (!path) {
    response.writeHead(404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ detail: 'Route not found.' }))
    return
  }
  const upstream = http.request(
    {
      hostname: '127.0.0.1',
      port: pythonPort,
      path,
      method: request.method,
      headers: { ...request.headers, host: `127.0.0.1:${pythonPort}` },
    },
    (pythonResponse) => {
      response.writeHead(pythonResponse.statusCode, pythonResponse.headers)
      pythonResponse.on('error', () => response.destroy())
      pythonResponse.pipe(response)
    },
  )
  upstream.setTimeout(180_000, () =>
    upstream.destroy(new Error('Python request timed out')),
  )
  upstream.on('error', () => {
    if (response.destroyed) return
    if (response.headersSent) return response.destroy()
    response.writeHead(502, { 'Content-Type': 'application/json' })
    response.end(
      JSON.stringify({
        detail:
          'Python service is unavailable or timed out. Check the Python terminal and try again.',
      }),
    )
  })
  request.on('aborted', () => upstream.destroy())
  request.on('error', () => upstream.destroy())
  response.on('close', () => upstream.destroy())
  request.pipe(upstream)
})

// Bind locally because this learning demo does not include user accounts.
server.listen(port, '127.0.0.1', () => {
  console.log(`Node API: http://127.0.0.1:${server.address().port}`)
})
