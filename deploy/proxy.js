/**
 * LifeFlow front door
 * ===================
 * One public port serves both halves of the app:
 *   /api/*, /socket.io/*, /health, /uploads/*  -> the Express backend (port 5001)
 *   everything else                            -> the Next.js frontend (port 3000)
 * WebSocket upgrades (socket.io) are tunnelled too, so live updates work.
 */
const http = require('http');
const net  = require('net');
const { spawn } = require('child_process');

const path          = require('path');

const PORT          = parseInt(process.env.PORT || '7860', 10);
const BACKEND_PORT  = parseInt(process.env.BACKEND_PORT || '5001', 10);
const FRONTEND_PORT = parseInt(process.env.FRONTEND_PORT || '3000', 10);

const children = [];

function launch(name, cmd, args, opts) {
  const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
  child.on('exit', (code, signal) => {
    console.error(`[${name}] exited (code=${code} signal=${signal}) — restarting in 2s`);
    setTimeout(() => launch(name, cmd, args, opts), 2000);
  });
  children.push(child);
  return child;
}

// ── Backend ────────────────────────────────────────────────────────────────
launch('backend', process.execPath, ['backend/src/index.js'], {
  cwd: __dirname,
  env: { ...process.env, PORT: String(BACKEND_PORT), NODE_ENV: process.env.NODE_ENV || 'production' },
});

// ── Frontend (Next standalone server) ──────────────────────────────────────
const FRONTEND_DIR   = process.env.FRONTEND_DIR   || path.join(__dirname, 'frontend');
const FRONTEND_ENTRY = process.env.FRONTEND_ENTRY || 'server.js';

launch('frontend', process.execPath, [FRONTEND_ENTRY], {
  cwd: FRONTEND_DIR,
  env: {
    ...process.env,
    PORT: String(FRONTEND_PORT),
    HOSTNAME: '127.0.0.1',
    NODE_ENV: process.env.NODE_ENV || 'production',
  },
});

// ── Router ─────────────────────────────────────────────────────────────────
function isBackendPath(url = '') {
  return (
    url.startsWith('/api') ||
    url.startsWith('/socket.io') ||
    url.startsWith('/health') ||
    url.startsWith('/uploads') ||
    url.startsWith('/files')
  );
}

function portFor(url) {
  return isBackendPath(url) ? BACKEND_PORT : FRONTEND_PORT;
}

function proxyHttp(req, res) {
  const port = portFor(req.url);
  const upstream = http.request(
    {
      host: '127.0.0.1',
      port,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: `127.0.0.1:${port}` },
    },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', (err) => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`LifeFlow is starting up (${err.code || err.message}). Refresh in a moment.`);
  });
  req.pipe(upstream);
}

function proxyUpgrade(req, socket, head) {
  const port = portFor(req.url);
  const target = net.connect(port, '127.0.0.1', () => {
    const headers = Object.entries(req.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    target.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    if (head && head.length) target.write(head);
    target.pipe(socket);
    socket.pipe(target);
  });
  target.on('error', () => socket.destroy());
  socket.on('error', () => target.destroy());
}

const server = http.createServer(proxyHttp);
server.on('upgrade', proxyUpgrade);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 LifeFlow front door on http://0.0.0.0:${PORT} (backend :${BACKEND_PORT}, frontend :${FRONTEND_PORT})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    children.forEach((c) => { try { c.kill(sig); } catch (_e) {} });
    process.exit(0);
  });
}
