import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// This project does not pull in @types/node; declare the bit the config uses.
declare const process: { env: Record<string, string | undefined> }

/**
 * Vite on its own knows nothing about Netlify Functions, so a POST to
 * /api/checkout under `npm run dev` landed on the dev server, came back as
 * HTML, and the checkout page could only say "we could not place the order".
 *
 * This plugin runs the very same handler file inside the dev server as a real
 * Request/Response, so the browser talks to the same code Netlify runs and the
 * terminal shows the actual failure when something is wrong. On Netlify the
 * redirect in netlify.toml still does the routing, so nothing here ships.
 */
function apiFunctions(): Plugin {
  return {
    name: 'mxt-api-functions',
    apply: 'serve',
    configureServer(server) {
      // Server-only variables (the Supabase service key) live in .env without
      // a VITE_ prefix, so Vite never exposes them to the browser. Functions
      // read them from process.env, so put them there for the dev server.
      const env = loadEnv(server.config.mode, server.config.root, '')
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) process.env[key] = value
      }

      server.middlewares.use((req, res, next) => {
        const nodeReq = req as unknown as DevRequest
        const nodeRes = res as unknown as DevResponse
        const url = typeof nodeReq.url === 'string' ? nodeReq.url : ''

        if (!url.startsWith('/api/')) {
          next()
          return
        }

        void (async () => {
          const requestUrl = new URL(url, `http://${nodeReq.headers.host ?? 'localhost'}`)
          const name = requestUrl.pathname.slice('/api/'.length).replace(/\/+$/, '')

          if (!/^[a-z0-9-]+$/.test(name)) {
            sendJson(nodeRes, 404, { error: 'Unknown endpoint.' })
            return
          }

          const method = (nodeReq.method ?? 'GET').toUpperCase()
          const headers = new Headers()
          for (const [key, value] of Object.entries(nodeReq.headers)) {
            if (typeof value === 'string') headers.set(key, value)
            else if (Array.isArray(value)) headers.set(key, value.join(', '))
          }

          const init: RequestInit = { method, headers }
          if (method !== 'GET' && method !== 'HEAD') {
            init.body = await readBody(nodeReq)
          }

          let handler: ((request: Request) => Promise<Response>) | undefined
          try {
            const module = (await server.ssrLoadModule(`/netlify/functions/${name}.ts`)) as {
              default?: (request: Request) => Promise<Response>
            }
            handler = module.default
          } catch {
            sendJson(nodeRes, 404, { error: `No function named "${name}".` })
            return
          }

          if (typeof handler !== 'function') {
            sendJson(nodeRes, 500, { error: `Function "${name}" has no default export.` })
            return
          }

          const response = await handler(new Request(requestUrl, init))
          nodeRes.statusCode = response.status
          response.headers.forEach((value, key) => nodeRes.setHeader(key, value))
          nodeRes.end(new Uint8Array(await response.arrayBuffer()))
        })().catch((error: unknown) => {
          server.config.logger.error(`[api] /${url} failed: ${String(error)}`)
          if (!nodeRes.headersSent) {
            sendJson(nodeRes, 500, { error: 'The checkout function crashed. Check the terminal.' })
          }
        })
      })
    },
  }
}

type DevRequest = {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  on(event: 'data', listener: (chunk: Uint8Array) => void): void
  on(event: 'end', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
}

type DevResponse = {
  statusCode: number
  headersSent: boolean
  setHeader(name: string, value: string): void
  end(chunk?: Uint8Array): void
}

function readBody(req: DevRequest): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = []
    let size = 0

    req.on('data', (chunk) => {
      size += chunk.byteLength
      if (size > 1_000_000) {
        reject(new Error('Request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const body = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) {
        body.set(chunk, offset)
        offset += chunk.byteLength
      }
      resolve(body)
    })
    req.on('error', reject)
  })
}

function sendJson(res: DevResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(new TextEncoder().encode(JSON.stringify(body)))
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), apiFunctions()],
  server: {
    // Vite otherwise binds ::1 on Windows, which a 127.0.0.1 request cannot
    // reach. Keep the dev server on the loopback address.
    host: '127.0.0.1',
    port: 5173,
  },
})
