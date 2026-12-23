/* Servidor local do painel, sem dependencias: node servidor.mjs  ->  http://localhost:4910
   Usa dados/dados.json se existir (fora do git); senao, dados ficticios. So atende esta maquina e nao tem login:
   nao publique na internet assim. */
import { createServer } from 'node:http';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarDemo } from './demo.mjs';

const RAIZ = fileURLToPath(new URL('.', import.meta.url)), PORTA = Number(process.env.PORTA || 4910);
const ARQ = join(RAIZ, 'dados', 'dados.json');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let demo = null;
const ler = () => existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, 'utf8')) : (demo ??= gerarDemo());
function gravar(d) {
  if (!existsSync(ARQ)) { demo = d; return; }
  writeFileSync(ARQ + '.tmp', JSON.stringify(d, null, 1)); renameSync(ARQ + '.tmp', ARQ);
}
const cent = v => Math.round(v * 100) / 100;

function mudar(rota, b) {
  const d = structuredClone(ler()), i = d.lancamentos.findIndex(l => l.id === b.id);
  if (i < 0) throw new Error('lançamento não existe');
  const l = d.lancamentos[i], antes = l.valor;
  if (rota === '/api/apagar') { d.lancamentos.splice(i, 1); l.valor = 0; }
  else {
    if (b.descricao !== undefined) { const t = String(b.descricao).trim(); if (!t || t.length > 200) throw new Error('descrição inválida'); l.descricao = t; }
    if (b.data !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(b.data) || Number.isNaN(Date.parse(b.data))) throw new Error('data inválida'); l.data = b.data; l.mes = b.data.slice(0, 7); }
    if (b.valor !== undefined) { if (!Number.isFinite(b.valor) || !b.valor) throw new Error('valor inválido'); l.valor = cent(b.valor); if (l.tipo !== 'interna') l.tipo = l.valor < 0 ? 'despesa' : 'receita'; }
    if (b.categoria_id !== undefined) { const c = d.categorias.find(x => x.id === b.categoria_id); if (!c) throw new Error('categoria inválida'); l.categoria = c.nome; }
    if (b.pessoa !== undefined) {
      const p = b.pessoa === null ? '' : String(b.pessoa).trim().slice(0, 40);
      if (p) { l.pessoas = [p]; if (!d.pessoas.includes(p)) d.pessoas.push(p); } else delete l.pessoas;
    }
  }
  // A fatura acompanha a mudanca de valor.
  const f = d.faturas.find(x => x.cartao + ' ' + x.vence === l.fatura);
  if (f && antes !== l.valor) { f.valor = cent(f.valor + antes - l.valor); f.saldo = Math.max(0, cent(f.valor - f.pago)); if (rota === '/api/apagar') f.itens--; }
  gravar(d);
  return d;
}

createServer(async (req, res) => {
  const json = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return json(403, { erro: 'só nesta máquina' });
    const rota = new URL(req.url, 'http://localhost').pathname;
    if (rota === '/api/dados') return json(200, ler());
    if (req.method === 'POST' && rota === '/api/sair') return json(200, { ok: true });
    if (req.method === 'POST' && (rota === '/api/editar' || rota === '/api/apagar')) {
      if (req.headers['x-fin'] !== '1') return json(403, { erro: 'pedido recusado' });
      let t = ''; for await (const p of req) { t += p; if (t.length > 64000) return json(413, { erro: 'pedido grande demais' }); }
      try { return json(200, { ok: true, dados: mudar(rota, JSON.parse(t)) }); } catch (e) { return json(400, { erro: e.message }); }
    }
    const nome = rota === '/' ? 'index.html' : rota.slice(1), arq = join(RAIZ, 'public', nome);
    if (!/^[\w-]+(\.[\w-]+)+$/.test(nome) || !existsSync(arq)) return json(404, { erro: 'não achei' });
    res.writeHead(200, { 'Content-Type': TIPOS[extname(arq)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(readFileSync(arq));
  } catch (e) { console.error(e); if (!res.headersSent) json(500, { erro: 'erro no servidor' }); }
}).listen(PORTA, '127.0.0.1', () => console.log(`Painel em http://localhost:${PORTA} (${existsSync(ARQ) ? 'dados/dados.json' : 'dados fictícios'})`));
