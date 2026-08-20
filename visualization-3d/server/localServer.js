// 로컬 개발용 Neo4j API 서버 — Vercel 배포 없이 프런트엔드와 함께 전체 스택을 테스트한다.
// Vercel Function(api/graph.js)과 동일한 server/core/handler.js를 공유한다.
// 실행: npm run dev:api  (또는 npm run dev:full 로 Vite와 동시 실행)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleGraphRequest } from './core/handler.js';

const PORT = Number(process.env.API_PORT) || 8787;
const MAX_BODY_BYTES = 100 * 1024;

// .env.local의 서버 전용 환경 변수를 로드한다 (이미 설정된 값은 덮어쓰지 않음).
// 값은 어디에도 로그로 남기지 않는다.
function loadEnvLocal() {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvLocal();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname !== '/api/graph') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND' } }));
    return;
  }

  const chunks = [];
  let received = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    received += chunk.length;
    if (received > MAX_BODY_BYTES) {
      aborted = true;
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'INVALID_REQUEST' } }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', async () => {
    if (aborted) return;
    let body = null;
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
    }

    try {
      const result = await handleGraphRequest({ method: req.method, body, env: process.env });
      res.writeHead(result.status, { 'Content-Type': 'application/json', ...(result.headers || {}) });
      res.end(JSON.stringify(result.body));
    } catch {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR' } }));
    }
  });
});

server.listen(PORT, () => {
  const enabled = process.env.NEO4J_SOURCE_ENABLED === 'true';
  const configured = Boolean(process.env.NEO4J_URI && process.env.NEO4J_USERNAME && process.env.NEO4J_PASSWORD);
  // 자격증명 값은 절대 출력하지 않는다 — 상태 불리언만 표시.
  console.log(`[dev-api] http://localhost:${PORT}/api/graph (Neo4j enabled: ${enabled}, configured: ${configured})`);
});
