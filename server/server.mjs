// 포니더비클럽 서버: node server/server.mjs  (Node.js 18 이상)
// 환경변수: PORT(기본 8080), DATA_DIR(기본 ./data), WALLET_SECRET(선택)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createClub, Fail } from './club.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8080);
const club = createClub({ dataDir: process.env.DATA_DIR || path.join(root, 'data'), secret: process.env.WALLET_SECRET });
const pagePath = fs.existsSync(path.join(root, 'index.html')) ? path.join(root, 'index.html') : path.join(root, 'dist', 'index.html');
let page = fs.readFileSync(pagePath), pageTime = fs.statSync(pagePath).mtimeMs;
function currentPage() { // 빌드를 다시 하면 새 파일을 읽음
  try { const m = fs.statSync(pagePath).mtimeMs; if (m !== pageTime) { page = fs.readFileSync(pagePath); pageTime = m } } catch { }
  return page;
}

setInterval(() => club.clean(), 200).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(currentPage());
  }
  if (req.method === 'GET' && url.pathname === '/health') { res.writeHead(200); return res.end('ok') }
  if (req.method === 'GET' && url.pathname === '/favicon.ico') { res.writeHead(204); return res.end() }
  if (url.pathname !== '/api' || req.method !== 'POST') { res.writeHead(404); return res.end() }
  try {
    if (!String(req.headers['content-type']).startsWith('application/json')) throw new Fail('요청 형식 오류');
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Fail('요청 주소 오류');
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 2048) throw new Fail('요청이 너무 큼') }
    const input = JSON.parse(body || '{}');
    const token = (req.headers.cookie || '').match(/(?:^|; )pdc_sid=([a-f0-9]{48})(?:;|$)/)?.[1];
    const id = club.account(token, input.receipt);
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `pdc_sid=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure}`);
    const out = club.act(id, input.op, input);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(out));
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e instanceof Fail ? e.message : '서버 오류' }));
  }
});
server.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces()).flat().find(n => n && n.family === 'IPv4' && !n.internal)?.address;
  console.log(`포니더비클럽 서버 실행 중\n  이 컴퓨터: http://localhost:${PORT}` + (lan ? `\n  같은 Wi-Fi 친구: http://${lan}:${PORT}` : ''));
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { club.flush(); process.exit(0) });
