'use strict';
/* Painel de financas. Os dados chegam em window.DADOS (formato no README), vindos de GET /api/dados.
   Clicar num lancamento abre a edicao, que faz POST /api/editar e recebe os dados novos. */

let D = window.DADOS;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = ym => MESES[+ym.slice(5, 7) - 1] + '/' + ym.slice(2, 4);
const nomeMesLongo = ym => MESES_LONGOS[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4);
const somaMes = (ym, n) => { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); };
const faixa = (a, b) => { const r = []; for (let x = a; x <= b; x = somaMes(x, 1)) r.push(x); return r; };
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fmt = v => BRL.format(v);
const fmt0 = v => BRL0.format(v);
const curto = v => { const a = Math.abs(v); if (a >= 1000) return 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'; return 'R$ ' + Math.round(v); };
const pct = v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dataBR = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const soma = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

const HOJE = new Date(D.geradoEm).toLocaleDateString('sv-SE');
const MES_ATUAL = HOJE.slice(0, 7);
const DIA_HOJE = +HOJE.slice(8, 10);
const HORIZONTE = somaMes(MES_ATUAL, 5);

const COR = { ganho: '#3b7d23', gasto: '#d0573e', gastoClaro: '#efb4a6', ganhoClaro: '#a9cf95', media: '#0e0e0c', s1: '#257de0', s2: '#f47230', s3: '#00b894', s4: '#f2a600' };

/* ---------- Pessoas (terceiros) ---------- */
// Regras pessoais (comecam vazias). PESSOA_CAT: categoria que ja diz de quem e a compra. Ex.: { 'irmao': 'Irmao' }
const PESSOA_CAT = {};
// Compra dividida: a fracao que e da outra pessoa, por categoria. Ex.: { 'irmao / meu': 0.5 }
const RATEIO_CAT = {};
// Categorias de dinheiro de terceiro sem dono definido.
const CAT_TERCEIRO = new Set(['compras para terceiros', 'terceiros me pagando', 'acertos e reembolsos', 'receita compartilhada']);
const tagsSalvas = () => { try { return JSON.parse(localStorage.getItem('fin-tags') || '{}'); } catch { return {}; } };

function pessoaDe(l, catK) {
  const tag = tagsSalvas()[l.id];
  if (tag) return tag;
  if (l.pessoas && l.pessoas.length) return l.pessoas[0];
  if (PESSOA_CAT[catK]) return PESSOA_CAT[catK];
  if (CAT_TERCEIRO.has(catK)) return '?';
  return null;
}

/* ---------- Fixos (heuristica para o prototipo) ---------- */
const chaveFixo = d => semAcento(d).replace(/\(.*?\)/g, ' ').replace(/parcela\s*\d+\s*\/\s*\d+/g, ' ').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 3).join(' ');

/* ---------- Normalizacao ---------- */
let U = [], FAT = new Map(), CATS = [], CONTAS = [], PESSOAS = [], PRIMEIRO_MES = MES_ATUAL;

function construir() {
  FAT = new Map(D.faturas.map(f => [f.cartao + ' ' + f.vence, f]));
  const nomesCat = {};
  for (const l of D.lancamentos) {
    const k = l.categoria.trim().toLowerCase();
    if (!nomesCat[k] || (/^[A-ZÀ-Ú]/.test(l.categoria) && !/^[A-ZÀ-Ú]/.test(nomesCat[k]))) nomesCat[k] = l.categoria.trim();
  }
  const rotuloConta = o => cap(o.replace(/^(conta|cartão) /, '')) + (o.startsWith('cartão') ? ' (cartão)' : '');

  const base = D.lancamentos.map(l => {
    const catK = l.categoria.trim().toLowerCase();
    const cartao = l.origem.startsWith('cartão');
    const pessoa = (l.tipo === 'despesa' || l.tipo === 'receita') ? pessoaDe(l, catK) : null;
    const frac = pessoa ? (RATEIO_CAT[catK] && !tagsSalvas()[l.id] ? RATEIO_CAT[catK] : 1) : 0;
    const pago = l.pago === 'sim';
    const f = l.fatura ? FAT.get(l.fatura) : null;
    return {
      id: String(l.id), data: l.data, mes: l.data.slice(0, 7), mesPag: (l.fatura_vence || l.data).slice(0, 7),
      origem: l.origem, conta: rotuloConta(l.origem), cartao, desc: l.descricao, cat: cap(nomesCat[catK]), catK,
      valor: l.valor, tipo: l.tipo, pago, parcela: l.parcela || '', fatura: l.fatura || '', fat: f,
      faturaPaga: !!f && (f.situacao === 'paga' || f.saldo < 0.5),
      sintetico: false, estimado: false, fixo: false, pessoa, frac,
      previsto: l.data > HOJE || (!cartao && !pago),
    };
  });

  // Categorias de gasto variavel: nunca viram fixo, mesmo com compras parecidas todo mes.
  const CAT_VARIAVEL = new Set(['lanches e besteiras', 'bares e restaurantes', 'mercado', 'compras', 'cuidados pessoais', 'não identificado', 'presentes e doações', 'compras para terceiros']);
  // Fixos: mesma descricao em 3 meses ou mais, cerca de uma vez por mes, valor estavel.
  const grupos = new Map();
  for (const l of base) {
    if (l.tipo !== 'despesa' || l.parcela || CAT_VARIAVEL.has(l.catK)) continue;
    const k = chaveFixo(l.desc); if (!k) continue;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(l);
  }
  for (const [, g] of grupos) {
    const meses = new Set(g.map(l => l.mes));
    if (meses.size < 3 || g.length / meses.size > 1.5) continue;
    const vs = g.map(l => Math.abs(l.valor)); const med = vs.reduce((a, b) => a + b, 0) / vs.length;
    const dp = Math.sqrt(vs.reduce((a, v) => a + (v - med) ** 2, 0) / vs.length);
    if (dp / med < 0.35) g.forEach(l => { l.fixo = true; });
  }

  // Boletos previstos (lista PREVISTOS do painel atual), que nao existem como lancamento.
  const prev = D.vencimentos.filter(v => v.tipo === 'boleto previsto').map((v, i) => {
    const catK = (v.periodo || 'outros').toLowerCase();
    return {
      id: 'prev-' + i, data: v.data, mes: v.data.slice(0, 7), mesPag: v.data.slice(0, 7), origem: 'previsto', conta: 'Boleto previsto',
      cartao: false, desc: v.descricao, cat: cap(nomesCat[catK] || v.periodo || 'Outros'), catK, valor: -v.valor, tipo: 'despesa', pago: false,
      parcela: '', fatura: '', fat: null, faturaPaga: false, sintetico: true, estimado: false, fixo: true, pessoa: null, frac: 0, previsto: true,
    };
  });
  let todos = base.concat(prev);

  // Estende fixos e previstos ate o horizonte de 6 meses repetindo o ultimo valor (estimativa).
  const series = new Map();
  for (const l of todos) {
    if (!(l.sintetico || (l.fixo && !l.cartao && l.previsto))) continue;
    const k = chaveFixo(l.desc);
    const a = series.get(k); if (!a || l.data > a.data) series.set(k, l);
  }
  let n = 0;
  for (const [, ult] of series) {
    if (ult.mes < MES_ATUAL || ult.mes >= HORIZONTE) continue;
    for (let ym = somaMes(ult.mes, 1); ym <= HORIZONTE; ym = somaMes(ym, 1)) {
      const dia = Math.min(28, +ult.data.slice(8, 10));
      todos.push({ ...ult, id: 'est-' + (n++), data: ym + '-' + String(dia).padStart(2, '0'), mes: ym, mesPag: ym, sintetico: true, estimado: true, previsto: true, pago: false });
    }
  }
  U = todos;

  const cats = new Map();
  for (const l of U) if (l.tipo === 'despesa' || l.tipo === 'receita') cats.set(l.catK, l.cat);
  CATS = [...cats].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const contas = new Set(U.filter(l => !l.sintetico).map(l => l.conta));
  CONTAS = [...contas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  PESSOAS = [...new Set(U.filter(l => l.pessoa && l.pessoa !== '?').map(l => l.pessoa))].sort();
  PRIMEIRO_MES = U.filter(l => !l.sintetico).reduce((m, l) => l.mes < m ? l.mes : m, MES_ATUAL);
}

/* ---------- Estado e URL ---------- */
const F0 = { per: '6', mov: 'tudo', conta: '', cat: '', pessoa: 'meu', nat: 'todos', sit: 'real', regime: 'fatura', q: '' };
// Lado mostrado nas telas de categoria: o filtro global manda; sem ele, a escolha local (gasto por padrao).
const ladoAtual = () => E.f.mov === 'ganho' || E.f.mov === 'gasto' ? E.f.mov : (E.s.lado === 'ganho' ? 'ganho' : 'gasto');
const passaMov = l => E.f.mov === 'gasto' ? l.tipo === 'despesa' : E.f.mov === 'ganho' ? l.tipo === 'receita' : true;
const TELAS = {
  geral: { titulo: 'Visão geral', sobre: 'Como está o mês e para onde vai', sub: 'Gasto e ganho mês a mês, com o que já está comprometido nos próximos meses.', esconde: ['sit'], esteMes: true },
  categorias: { titulo: 'Categorias', sobre: 'Para onde vai o dinheiro', sub: 'Ranking, evolução e comparação com a sua média. Clique numa categoria para descer até os lançamentos.', esconde: [], esteMes: true },
  proximos: { titulo: 'Próximos meses', sobre: 'O que já está comprometido', sub: 'Faturas de cada cartão, parcelas que ainda vão cair e boletos fixos, pelo mês em que o dinheiro sai.', esconde: ['sit', 'regime', 'per'] },
  terceiros: { titulo: 'Terceiros', sobre: 'Dinheiro dos outros', sub: 'Compras que você fez para outra pessoa e o que ela já devolveu. Esse dinheiro fica fora do seu gasto e do seu ganho.', esconde: ['sit', 'regime', 'per', 'pessoa', 'cat', 'nat'] },
  lancamentos: { titulo: 'Lançamentos', sobre: 'Tudo, linha por linha', sub: 'Tabela com os mesmos filtros das outras telas, busca e ordenação.', esconde: [], esteMes: true },
};
let E = { tela: 'geral', f: { ...F0 }, s: {} };

function lerHash() {
  const [rota, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const p = new URLSearchParams(qs || '');
  const f = { ...F0 }; for (const k of Object.keys(F0)) if (p.has(k)) f[k] = p.get(k);
  const s = {}; for (const k of ['c', 'm', 'p', 'fat', 'lado', 'vis', 'ord', 'int', 'lim', 'dd', 'ant', 'ca', 'cb', 'cd', 'det', 'dv', 'do', 'dc', 'rit', 'rolar']) if (p.has(k)) s[k] = p.get(k);
  E = { tela: TELAS[rota] ? rota : 'geral', f, s };
}
function irPara(tela, mudF = {}, mudS = null, manterS = false) {
  const f = { ...E.f, ...mudF };
  const s = mudS === null ? (manterS ? E.s : {}) : { ...(manterS ? E.s : {}), ...mudS };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== F0[k]) p.set(k, v);
  for (const [k, v] of Object.entries(s)) if (v !== '' && v != null) p.set(k, v);
  const h = '#/' + tela + (p.toString() ? '?' + p : '');
  if (location.hash === h) render(); else location.hash = h;
}
const mudaFiltro = mud => irPara(E.tela, mud, null, true);
const mudaSel = mud => irPara(E.tela, {}, mud, true);

/* ---------- Filtros ---------- */
const ehMov = l => l.tipo === 'despesa' || l.tipo === 'receita';
function valorDe(l, f = E.f) {
  const p = f.pessoa;
  if (p === 'tudo') return l.valor;
  if (p === 'meu') return l.valor * (1 - l.frac);
  if (p === 'terceiros') return l.valor * l.frac;
  if (p.startsWith('p:')) return l.pessoa === p.slice(2) ? l.valor * l.frac : 0;
  return l.valor;
}
const mesDe = (l, f = E.f) => f.regime === 'fatura' ? l.mesPag : l.mes;
function passa(l, f = E.f, op = {}) {
  if (!ehMov(l)) return false;
  if (f.conta && l.conta !== f.conta) return false;
  if (f.cat && l.catK !== f.cat) return false;
  if (f.nat === 'fixos' && !l.fixo) return false;
  if (f.nat === 'parcelados' && !l.parcela) return false;
  if (f.nat === 'avulsos' && (l.fixo || l.parcela)) return false;
  if (!op.ignorarSit) { if (f.sit === 'real' && l.previsto) return false; if (f.sit === 'prev' && !l.previsto) return false; }
  if (!op.ignorarPessoa && Math.abs(valorDe(l, f)) < 0.005) return false;
  if (f.q && !textoBusca(l).includes(semAcento(f.q.trim()))) return false;
  return true;
}
// Busca por nome, categoria, conta, pessoa, valor (106,73 ou 1.257,78) e data (15/12 ou 15/12/26).
function textoBusca(l) {
  const a = Math.abs(l.valor);
  return semAcento([l.desc, l.cat, l.conta, l.pessoa || '', a.toFixed(2).replace('.', ','), BRL.format(a).replace(/^R\$\s?/, ''), dataBR(l.data)].join(' '));
}
function janela(f = E.f) {
  let ini = f.per === 'tudo' ? PRIMEIRO_MES : somaMes(MES_ATUAL, -(+f.per - 1));
  if (ini < PRIMEIRO_MES) ini = PRIMEIRO_MES;
  const fim = f.sit === 'real' ? MES_ATUAL : HORIZONTE;
  const meses = faixa(ini, fim);
  // "Este mes" nao tem mes completo: medias e estimativas usam os 3 meses anteriores.
  const completos = f.per === '1' ? faixa(somaMes(MES_ATUAL, -3), somaMes(MES_ATUAL, -1)).filter(m => m >= PRIMEIRO_MES) : meses.filter(m => m < MES_ATUAL);
  return { ini, fim, meses, completos };
}
function porMes(lista, f = E.f) {
  const r = {};
  for (const l of lista) {
    const m = mesDe(l, f); const v = valorDe(l, f);
    r[m] = r[m] || { gasto: 0, ganho: 0 };
    if (l.tipo === 'despesa') r[m].gasto += -v; else r[m].ganho += v;
  }
  return r;
}
const media = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

/* ---------- Projecao (o que ainda vai sair, pelo mes do pagamento) ---------- */
function comprometido(l) {
  if (l.tipo !== 'despesa') return false;
  if (l.cartao) return !l.faturaPaga && l.mesPag >= MES_ATUAL;
  return l.sintetico || (!l.pago && l.mes >= MES_ATUAL);
}
const TIPOS_PROJ = [
  { id: 'avista', label: 'Cartão (compras à vista)', cor: COR.s1, de: l => l.cartao && !l.parcela },
  { id: 'parcelas', label: 'Parcelas no cartão', cor: COR.s2, de: l => l.cartao && !!l.parcela },
  { id: 'fixos', label: 'Fixos e boletos', cor: COR.s3, de: l => !l.cartao && l.fixo },
  { id: 'outros', label: 'Outras contas a pagar', cor: COR.s4, de: l => !l.cartao && !l.fixo },
];
const fatorFat = l => l.fat && l.fat.valor > 0 ? Math.min(1, Math.max(0, l.fat.saldo / l.fat.valor)) : 1;
function projecao(f = E.f) {
  const meses = faixa(MES_ATUAL, HORIZONTE);
  const itens = U.filter(l => comprometido(l) && passa(l, f, { ignorarSit: true }) && l.mesPag <= HORIZONTE);
  const r = {};
  for (const m of meses) { r[m] = { total: 0, itens: [] }; TIPOS_PROJ.forEach(t => { r[m][t.id] = 0; }); }
  for (const l of itens) {
    const t = TIPOS_PROJ.find(t => t.de(l));
    // Fatura paga em parte: conta so a fracao que ainda falta pagar.
    const v = -valorDe(l, f) * fatorFat(l);
    r[l.mesPag][t.id] += v; r[l.mesPag].total += v; r[l.mesPag].itens.push(l);
  }
  const aReceber = {};
  for (const l of U) if (l.tipo === 'receita' && l.previsto && l.pessoa && l.mesPag >= MES_ATUAL && l.mesPag <= HORIZONTE) aReceber[l.mesPag] = (aReceber[l.mesPag] || 0) + l.valor;
  // Dia a dia: o que ainda nao foi gasto e costuma ser (mercado, lanches, transporte...).
  // Previsao so com o contratado e um teto otimista; aqui entra a media do gasto variavel.
  const { mediaVar, variavelAgora } = gastoVariavel(f);
  for (const m of meses) {
    const jaNoMes = m === MES_ATUAL ? variavelAgora : r[m].avista;
    r[m].diaadia = Math.max(0, mediaVar - jaNoMes);
    r[m].previsao = r[m].total + r[m].diaadia;
  }
  return { meses, r, aReceber, mediaVar };
}
// Categorias onde moram boletos e contas que ja entram como contratado. Ficam fora do
// dia a dia para nao contar duas vezes (muitos boletos nao sao reconhecidos como fixo
// porque a descricao muda todo mes, como "Pagamento de boleto").
const CAT_CONTRATADAS = new Set(['financiamento', 'casa', 'dívidas e empréstimos', 'impostos e taxas', 'trabalho', 'assinaturas e serviços']);
const ehDiaADia = l => l.tipo === 'despesa' && !l.fixo && !l.parcela && !l.sintetico && !CAT_CONTRATADAS.has(l.catK)
  && Math.abs(l.valor) <= 1500 && !(l.catK === 'não identificado' && Math.abs(l.valor) > 300);
const mediana = arr => { if (!arr.length) return 0; const a = arr.slice().sort((x, y) => x - y), k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
function gastoVariavel(f = E.f) {
  const fr = { ...f, sit: 'real', regime: 'compra', nat: 'todos' };
  const ls = U.filter(l => ehDiaADia(l) && passa(l, fr));
  const jan = janela(fr); const comp = jan.completos.length ? jan.completos : jan.meses;
  const pm = {}; for (const l of ls) pm[l.mes] = (pm[l.mes] || 0) + -valorDe(l, fr);
  return { mediaVar: mediana(comp.map(m => pm[m] || 0)), variavelAgora: pm[MES_ATUAL] || 0 };
}
const COR_DIA = '#8f8a7f';

/* Icones de traco das categorias (desenhados aqui, sem biblioteca). */
const ICONES = {
 "predio": "<rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"1\"/><path d=\"M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2\"/>",
 "casa": "<path d=\"M3 11 12 4l9 7\"/><path d=\"M5 10v10h14V10\"/><path d=\"M10 20v-6h4v6\"/>",
 "sacola": "<path d=\"M5 8h14l-1 13H6z\"/><path d=\"M9 8V6a3 3 0 0 1 6 0v2\"/>",
 "carro": "<path d=\"M4 15l1.5-6a2 2 0 0 1 1.9-1.5h9.2a2 2 0 0 1 1.9 1.5L20 15\"/><rect x=\"3\" y=\"15\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M7 19v2M17 19v2\"/>",
 "repetir": "<path d=\"M4 12a8 8 0 0 1 14-5.3L20 9\"/><path d=\"M20 4v5h-5\"/><path d=\"M20 12a8 8 0 0 1-14 5.3L4 15\"/><path d=\"M4 20v-5h5\"/>",
 "brilho": "<path d=\"M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z\"/><path d=\"M19 16v4M17 18h4\"/>",
 "duvida": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6\"/><path d=\"M12 17h.01\"/>",
 "talheres": "<path d=\"M6 3v8a2 2 0 0 0 2 2v8M10 3v8a2 2 0 0 1-2 2M8 3v6\"/><path d=\"M17 21V3c-2 1-3 3.5-3 7v3h3\"/>",
 "xicara": "<path d=\"M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z\"/><path d=\"M17 11h1.5a2.5 2.5 0 0 1 0 5H17\"/><path d=\"M8 3v3M12 3v3\"/>",
 "maleta": "<rect x=\"3\" y=\"7\" width=\"18\" height=\"13\" rx=\"2\"/><path d=\"M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18\"/>",
 "carrinho": "<circle cx=\"9\" cy=\"20\" r=\"1.5\"/><circle cx=\"18\" cy=\"20\" r=\"1.5\"/><path d=\"M2 3h3l2.7 12.5a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6\"/>",
 "recibo": "<path d=\"M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z\"/><path d=\"M9 8h6M9 12h6\"/>",
 "camisa": "<path d=\"M8 3 4 5.5 2.5 10 6 11v10h12V11l3.5-1L20 5.5 16 3a4 4 0 0 1-8 0z\"/>",
 "coracao": "<path d=\"M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z\"/>",
 "bilhete": "<path d=\"M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3z\"/><path d=\"M14 7v2M14 11v2M14 15v2\"/>",
 "cartao": "<rect x=\"2.5\" y=\"5\" width=\"19\" height=\"14\" rx=\"2\"/><path d=\"M2.5 10h19M6 15h4\"/>",
 "pontos": "<circle cx=\"5\" cy=\"12\" r=\"1.3\"/><circle cx=\"12\" cy=\"12\" r=\"1.3\"/><circle cx=\"19\" cy=\"12\" r=\"1.3\"/>",
 "tesoura": "<circle cx=\"6\" cy=\"6\" r=\"3\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><path d=\"M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12\"/>",
 "pessoa": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7\"/>",
 "pessoas": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6\"/><path d=\"M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.1.7 3.5 2.8 3.5 5.7\"/>",
 "dado": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"3\"/><circle cx=\"8.5\" cy=\"8.5\" r=\"1\"/><circle cx=\"15.5\" cy=\"15.5\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
 "livro": "<path d=\"M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z\"/><path d=\"M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3\"/>",
 "presente": "<rect x=\"3\" y=\"8\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M5 12v9h14v-9M12 8v13\"/><path d=\"M12 8c-1.5-3-5-3.5-5-1.5S10 8 12 8c2 0 5 .5 5-1.5S13.5 5 12 8z\"/>",
 "carteira": "<path d=\"M3 7a2 2 0 0 1 2-2h13v4\"/><path d=\"M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z\"/><path d=\"M16 14.5h.01\"/>",
 "sobe": "<path d=\"M3 17l6-6 4 4 8-8\"/><path d=\"M15 7h6v6\"/>",
 "globo": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18\"/>",
 "codigo": "<path d=\"M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14\"/>",
 "troca": "<path d=\"M4 8h14l-3-3M20 16H6l3 3\"/>",
 "etiqueta": "<path d=\"M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\"1.3\"/>"
};
const REGRAS_ICONE = [["financiamento","predio"],["^casa$","casa"],["compras para terceiros","pessoas"],["^compras$","sacola"],["transporte|uber","carro"],["assinatura","repetir"],["^ia$|ferramentas","brilho"],["nao identificado","duvida"],["bares|restaurante","talheres"],["lanche","xicara"],["trabalho","maleta"],["mercado","carrinho"],["imposto|taxa","recibo"],["roupa","camisa"],["saude","coracao"],["lazer|hobb","bilhete"],["divida|emprestimo|pagamento de fatura","cartao"],["^outros$","pontos"],["cuidados","tesoura"],["terceiros|compartilhada","pessoas"],["educa","livro"],["presente|doac","presente"],["salario|13|outras receitas","carteira"],["rendimento","sobe"],["acerto|reembolso|transfer|repasse","troca"]].map(([r, i]) => [new RegExp(r), i]);
const svgIco = (nome, cls = 'ico-cat') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ICONES.etiqueta}</svg>`;
function icoCat(nomeCat) {
  const n = semAcento(String(nomeCat)).trim();
  const r = REGRAS_ICONE.find(([re]) => re.test(n));
  return svgIco(r ? r[1] : 'etiqueta');
}

function rendaMedia() {
  const f = { ...E.f, sit: 'real', cat: '', nat: 'todos', conta: '', q: '' };
  const pm = porMes(U.filter(l => passa(l, f)), f);
  const jan = janela(f); const comp = jan.completos.length ? jan.completos : jan.meses;
  return media(comp.map(m => (pm[m] || {}).ganho || 0));
}

/* ---------- Graficos em SVG ---------- */
let uid = 0;
function passoBonito(max) {
  if (!(max > 0)) return { max: 100, ticks: [0, 50, 100] };
  const bruto = max / 4, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].find(k => k * mag >= bruto) * mag;
  const topo = Math.ceil(max / passo) * passo; const ticks = [];
  for (let t = 0; t <= topo + 1e-9; t += passo) ticks.push(t);
  return { max: topo, ticks };
}
function barra(x, y, w, h, r, fill, extra = '') {
  if (!(h > 0.4) || !(w > 0)) return '';
  r = Math.min(r, h, w / 2);
  return `<path d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" fill="${fill}" ${extra}/>`;
}
function grafico(el, o) {
  const id = 'g' + (uid++);
  // No celular o grafico e desenhado na largura real, para o texto nao encolher.
  const larguraReal = el.clientWidth || 760;
  const estreito = larguraReal < 560;
  const W = estreito ? Math.max(280, larguraReal) : Math.max(o.largura || 760, Math.min(larguraReal, 1400));
  const H = estreito ? Math.round((o.altura || 270) * 0.92) : (o.altura || 270);
  const m = estreito ? { l: 44, r: 8, t: 24, b: 28 } : { l: 62, r: o.rotuloLinhas ? 92 : 14, t: 24, b: 30 };
  const n = o.meses.length, iw = W - m.l - m.r, ih = H - m.t - m.b, bw = iw / n;
  const rotuloMes = (ym, i) => !estreito ? nomeMes(ym) : (n > 8 && i % 2 && ym !== MES_ATUAL ? '' : MESES[+ym.slice(5, 7) - 1]);
  // Rotulo de valor so se couber na coluna.
  const cabe = txt => !estreito || String(txt).length * 6.2 <= bw - 2;
  const vals = o.meses.map(ym => o.series.map(s => Math.max(0, s.val(ym) || 0)));
  let max = 0;
  vals.forEach(vs => { max = Math.max(max, o.empilhar ? vs.reduce((a, b) => a + b, 0) : Math.max(0, ...vs)); });
  (o.linhas || []).forEach(L => o.meses.forEach(ym => { const v = L.val(ym); if (v != null) max = Math.max(max, v); }));
  const esc_ = passoBonito(max * 1.06);
  const y = v => m.t + ih - (v / esc_.max) * ih;
  const preench = (se, ym) => se.hachura && se.hachura(ym) ? `url(#${id}-${se.id})` : se.cor;
  const contorno = (se, ym) => se.hachura && se.hachura(ym) ? `stroke="${se.cor}" stroke-width="1.2"` : '';
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titulo || 'gráfico')}"><defs>`;
  o.series.forEach(se => { s += `<pattern id="${id}-${se.id}" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="${se.cor}" opacity=".18"/><line x1="1" y1="0" x2="1" y2="6" stroke="${se.cor}" stroke-width="2"/></pattern>`; });
  s += '</defs>';
  esc_.ticks.forEach(t => { s += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${curto(t)}</text>`; });
  if (o.divisor) { const i = o.meses.indexOf(o.divisor); if (i > 0) { const x = m.l + i * bw; s += `<line x1="${x}" x2="${x}" y1="${m.t - 16}" y2="${y(0)}" stroke="#cfc9bb" stroke-dasharray="3 3"/><text x="${x + 6}" y="${m.t - 8}" font-size="10">${esc(o.divisorTexto || '')}</text>`; } }
  o.meses.forEach((ym, i) => {
    const x0 = m.l + i * bw;
    s += `<g class="coluna${o.sel === ym ? ' selecionada' : ''}" data-ym="${ym}"><rect class="realce" x="${x0 + 2}" y="${m.t - 6}" width="${bw - 4}" height="${ih + 6}" rx="6"/>`;
    if (o.empilhar) {
      const pad = Math.max(bw * 0.22, 4), w = bw - 2 * pad; let acc = 0;
      const segs = o.series.map((se, j) => ({ se, v: vals[i][j] })).filter(z => z.v > 0);
      segs.forEach((z, k) => {
        const y1 = y(acc + z.v), y0 = y(acc);
        s += barra(x0 + pad, y1, w, y0 - y1 - (k > 0 ? 2 : 0), k === segs.length - 1 ? 4 : 0, preench(z.se, ym), contorno(z.se, ym));
        acc += z.v;
      });
      if (o.rotuloTotal && acc > 0) { const t = estreito ? curto(acc).replace('R$ ', '') : curto(acc); if (cabe(t)) s += `<text class="rotulo-valor" x="${x0 + bw / 2}" y="${y(acc) - 6}" text-anchor="middle">${t}</text>`; }
    } else {
      const pad = Math.max(bw * 0.16, 3), gw = (bw - 2 * pad) / o.series.length;
      o.series.forEach((se, j) => { const v = vals[i][j]; s += barra(x0 + pad + j * gw + 1, y(v), gw - 2, y(0) - y(v), 4, preench(se, ym), contorno(se, ym)); });
      if (o.rotulos) { const r = o.rotulos(ym, i); if (r != null && cabe(r)) { const v = Math.max(...vals[i]); s += `<text class="rotulo-valor" x="${x0 + bw / 2}" y="${y(v) - 6}" text-anchor="middle">${esc(r)}</text>`; } }
    }
    s += `<text x="${x0 + bw / 2}" y="${H - 10}" text-anchor="middle"${ym === MES_ATUAL ? ' font-weight="700" style="fill:#0e0e0c"' : ''}>${rotuloMes(ym, i)}</text>`;
    s += `<rect class="alvo" x="${x0}" y="${m.t - 6}" width="${bw}" height="${ih + 36}"/></g>`;
  });
  (o.linhas || []).forEach(L => {
    const pts = o.meses.map((ym, i) => [m.l + i * bw + bw / 2, L.val(ym)]).filter(p => p[1] != null);
    if (!pts.length) return;
    const tr = L.tracejada ? 'stroke-dasharray="6 4"' : '';
    if (L.reta) {
      const v = pts[0][1]; s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${L.cor}" stroke-width="2" ${tr} pointer-events="none"/>`;
      if (o.rotuloLinhas && !estreito) s += `<text x="${W - m.r + 6}" y="${y(v) + 4}" style="fill:#0e0e0c" font-weight="600">${esc(L.rotulo || curto(v))}</text>`;
    }
    else s += `<polyline points="${pts.map(p => p[0] + ',' + y(p[1])).join(' ')}" fill="none" stroke="${L.cor}" stroke-width="2" ${tr} pointer-events="none"/>` + pts.map(p => `<circle cx="${p[0]}" cy="${y(p[1])}" r="4" fill="${L.cor}" stroke="#fff" stroke-width="2" pointer-events="none"/>`).join('');
  });
  s += `<line class="eixo" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  let leg = '';
  if (o.legenda !== false && (o.series.length + (o.linhas || []).length) > 1) {
    leg = '<div class="legenda">' + o.series.map(se => `<span><i style="background:${se.cor}"></i>${esc(se.label)}</span>`).join('') +
      (o.legendaExtra || '') +
      (o.linhas || []).map(L => `<span><i class="${L.tracejada ? 'tracejada' : 'linha'}" style="background:${L.cor};border-color:${L.cor}"></i>${esc(L.label)}${estreito && L.reta ? ' (' + curto(L.val(o.meses[0])) + ')' : ''}</span>`).join('') + '</div>';
  }
  el.innerHTML = `<div class="grafico">${s}</div>${leg}`;
  $$('.coluna', el).forEach(g => {
    const ym = g.dataset.ym;
    if (o.dica) { g.addEventListener('mousemove', e => mostraDica(o.dica(ym), e)); g.addEventListener('mouseleave', escondeDica); }
    if (o.aoClicar) g.addEventListener('click', () => { escondeDica(); o.aoClicar(ym); });
  });
}
function rosca(fatias, total, sel, comLegenda = true) {
  // Rosca em SVG com legenda ao lado; cada fatia e clicavel (data-k).
  const R = 56, C = 2 * Math.PI * R; let acc = 0;
  if (sel && !fatias.some(f => f.k === sel)) sel = '';
  let s = '<svg viewBox="0 0 160 160" class="rosca-svg" role="img" aria-label="Divisão por categoria"><g transform="rotate(-90 80 80)">';
  for (const f of fatias) {
    const len = total ? f.v / total * C : 0;
    s += `<circle cx="80" cy="80" r="${R}" fill="none" stroke="${f.cor}" stroke-width="${sel && sel === f.k ? 30 : 24}" stroke-dasharray="${Math.max(0, len - 1.5)} ${C}" stroke-dashoffset="${-acc}"${f.k ? ` data-k="${esc(f.k)}" style="cursor:pointer"` : ''} opacity="${sel && sel !== f.k ? .35 : 1}"><title>${esc(f.nome)}: ${fmt(f.v)}</title></circle>`;
    acc += len;
  }
  s += `</g><text x="80" y="76" text-anchor="middle" class="rosca-rot">total</text><text x="80" y="96" text-anchor="middle" class="rosca-val">${curto(total)}</text></svg>`;
  const leg = '<ul class="rosca-leg">' + fatias.map(f => `<li${f.k ? ` data-k="${esc(f.k)}"` : ''} class="${sel && sel === f.k ? 'sel' : ''}"><i style="background:${f.cor}"></i><span class="n">${f.k ? icoCat(f.nome) : ''}${esc(f.nome)}</span><span class="v">${fmt0(f.v)}</span><span class="p">${Math.round(f.v / total * 100)}%</span></li>`).join('') + '</ul>';
  return '<div class="rosca' + (comLegenda ? '' : ' so') + '">' + s + (comLegenda ? leg : '') + '</div>';
}
function mini(vals, meses, med, lado = 'gasto', foco = '') {
  const W = 240, H = 64, n = vals.length, bw = W / n, max = Math.max(...vals, med, 1);
  const y = v => H - 14 - (v / max) * (H - 18);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">`;
  vals.forEach((v, i) => { s += barra(i * bw + bw * 0.18, y(v), bw * 0.64, (H - 14) - y(v), 3, (foco ? meses[i] !== foco : meses[i] === MES_ATUAL) ? (lado === 'gasto' ? COR.gastoClaro : COR.ganhoClaro) : (lado === 'gasto' ? COR.gasto : COR.ganho)); });
  s += `<line x1="0" x2="${W}" y1="${y(med)}" y2="${y(med)}" stroke="${COR.media}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  s += `<text x="0" y="${H - 2}" font-size="9" fill="#615b50">${nomeMes(meses[0])}</text><text x="${W}" y="${H - 2}" font-size="9" fill="#615b50" text-anchor="end">${nomeMes(meses[n - 1])}</text></svg>`;
  return s;
}
const dica = $('#dica');
function mostraDica(html, e) {
  dica.innerHTML = html; dica.style.display = 'block';
  const r = dica.getBoundingClientRect();
  let x = e.clientX + 16, y = e.clientY + 12;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 16;
  if (y + r.height > innerHeight - 8) y = innerHeight - r.height - 8;
  dica.style.left = x + 'px'; dica.style.top = y + 'px';
}
function escondeDica() { dica.style.display = 'none'; }
const linhaDica = (cor, label, v) => `<div class="l"><span>${cor ? `<i style="background:${cor}"></i>` : ''}${esc(label)}</span><span>${fmt(v)}</span></div>`;

/* ---------- Barra de filtros ---------- */
function grupo(chave, opcoes, rotulo) {
  return `<span class="grupo" role="group" aria-label="${rotulo}">${opcoes.map(([v, t]) => `<button data-f="${chave}" data-v="${v}" aria-pressed="${E.f[chave] === v}">${t}</button>`).join('')}</span>`;
}
let filtrosAbertos = false;
function renderFiltros() {
  const esconde = new Set(TELAS[E.tela].esconde);
  const partes = [];
  if (!esconde.has('per')) partes.push(grupo('per', (TELAS[E.tela].esteMes ? [['1', 'Este mês']] : []).concat([['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses'], ['tudo', 'Tudo']]), 'Período'));
  if (!esconde.has('mov')) partes.push(grupo('mov', [['tudo', 'Gastos e ganhos'], ['gasto', 'Só gastos'], ['ganho', 'Só ganhos']], 'Mostrar'));
  if (!esconde.has('sit')) partes.push(grupo('sit', [['real', 'Realizado'], ['prev', 'Previsto'], ['ambos', 'Os dois']], 'Situação'));
  if (!esconde.has('regime')) partes.push(grupo('regime', [['compra', 'Por compra'], ['fatura', 'Por fatura']], 'Mês contado por'));
  if (partes.length) partes.push('<span class="sep"></span>');
  const cartoes = CONTAS.filter(c => c.endsWith('(cartão)')), contas = CONTAS.filter(c => !c.endsWith('(cartão)'));
  partes.push(`<select data-f="conta" aria-label="Conta ou cartão"><option value="">Todas as contas e cartões</option><optgroup label="Cartões">${cartoes.map(c => `<option${E.f.conta === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup><optgroup label="Contas">${contas.map(c => `<option${E.f.conta === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup></select>`);
  if (!esconde.has('cat')) partes.push(`<select data-f="cat" aria-label="Categoria"><option value="">Todas as categorias</option>${CATS.map(([k, n]) => `<option value="${esc(k)}"${E.f.cat === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`);
  if (!esconde.has('pessoa')) partes.push(`<select data-f="pessoa" aria-label="De quem é o dinheiro"><option value="meu"${E.f.pessoa === 'meu' ? ' selected' : ''}>Só o meu (sem terceiros)</option><option value="tudo"${E.f.pessoa === 'tudo' ? ' selected' : ''}>Meu e de terceiros</option><option value="terceiros"${E.f.pessoa === 'terceiros' ? ' selected' : ''}>Só de terceiros</option>${PESSOAS.map(p => `<option value="p:${esc(p)}"${E.f.pessoa === 'p:' + p ? ' selected' : ''}>Só ${esc(p)}</option>`).join('')}</select>`);
  if (!esconde.has('nat')) partes.push(grupo('nat', [['todos', 'Todos os tipos'], ['fixos', 'Fixos'], ['parcelados', 'Parcelados'], ['avulsos', 'Avulsos']], 'Tipo de gasto'));

  // Filtros ativos como chips removiveis
  const chips = [];
  const nomeCat = k => (CATS.find(c => c[0] === k) || [, k])[1];
  if (E.f.mov !== 'tudo' && !esconde.has('mov')) chips.push(['mov', E.f.mov === 'gasto' ? 'Só gastos' : 'Só ganhos']);
  if (E.f.conta) chips.push(['conta', E.f.conta]);
  if (E.f.cat && !esconde.has('cat')) chips.push(['cat', 'Categoria: ' + nomeCat(E.f.cat)]);
  if (E.f.pessoa !== 'meu' && !esconde.has('pessoa')) chips.push(['pessoa', { tudo: 'Meu e de terceiros', terceiros: 'Só de terceiros' }[E.f.pessoa] || 'Só ' + E.f.pessoa.slice(2)]);
  if (E.f.nat !== 'todos' && !esconde.has('nat')) chips.push(['nat', { fixos: 'Só fixos', parcelados: 'Só parcelados', avulsos: 'Só avulsos' }[E.f.nat]]);
  if (E.f.regime !== F0.regime && !esconde.has('regime')) chips.push(['regime', 'Contando pela data da compra']);
  if (E.f.sit !== 'real' && !esconde.has('sit')) chips.push(['sit', E.f.sit === 'prev' ? 'Só previsto' : 'Realizado e previsto']);
  if (E.f.q) chips.push(['q', 'Busca: ' + E.f.q]);

  // No celular fica a primeira escolha (periodo) e um botao que abre o resto.
  if (partes.length) partes[0] = partes[0].startsWith('<select') ? partes[0].replace('<select ', '<select class="princ" ') : partes[0].replace('class="', 'class="princ ');
  // O filtro de gastos/ganhos tambem fica a vista no celular.

  const nAtivos = chips.filter(c => c[0] !== 'q').length;
  partes.push(`<button class="mais-filtros" id="mais-filtros" aria-expanded="${filtrosAbertos}">${filtrosAbertos ? 'Fechar filtros' : 'Filtros'}${nAtivos ? ' (' + nAtivos + ')' : ''}</button>`);
  $('#filtros').innerHTML = partes.join('');
  $('#filtros').classList.toggle('aberto', filtrosAbertos);
  $('#mais-filtros').onclick = () => { filtrosAbertos = !filtrosAbertos; renderFiltros(); };
  $$('#filtros [data-f]').forEach(c => {
    if (c.tagName === 'BUTTON') c.onclick = () => mudaFiltro({ [c.dataset.f]: c.dataset.v });
    else c.onchange = () => mudaFiltro({ [c.dataset.f]: c.value });
  });
  $('#ativos').innerHTML = chips.map(([k, t]) => `<span class="chip">${esc(t)}<button data-tira="${k}" aria-label="Tirar filtro ${esc(t)}">×</button></span>`).join('') +
    (chips.length > 1 ? '<button class="chip limpar" data-tira="*">Limpar filtros</button>' : '');
  $$('#ativos [data-tira]').forEach(b => b.onclick = () => {
    const k = b.dataset.tira;
    if (k === '*') { const f = { ...F0, per: E.f.per, sit: E.f.sit }; irPara(E.tela, f, null, true); }
    else mudaFiltro({ [k]: F0[k] });
  });
}

/* ---------- Telas ---------- */
const nomeCatK = k => (CATS.find(c => c[0] === k) || [, k])[1];
function selos(l) {
  let s = '';
  if (l.fixo) s += '<span class="selo fixo">fixo</span>';
  // Boletos que mudam de valor todo mes: a previsao repete o ultimo valor.
  if (l.sintetico && /energia|juros|financiamento/i.test(l.desc + ' ' + l.cat)) s += '<span class="selo previsto">valor muda todo mês (estimado)</span>';
  // Parcela so vira selo quando a descricao ainda nao diz qual e.
  if (l.parcela && !/parc(ela)?\s*0?\d+\s*\/\s*\d+/i.test(l.desc)) s += `<span class="selo parcela">parcela ${esc(l.parcela)}</span>`;
  if (l.estimado) s += '<span class="selo previsto">estimado</span>';
  else if (l.previsto) s += '<span class="selo previsto">previsto</span>';
  if (l.pessoa) s += `<span class="selo tagp">${l.pessoa === '?' ? 'terceiro sem pessoa' : esc(l.pessoa)}${l.frac < 1 && l.frac > 0 ? ' ' + Math.round(l.frac * 100) + '%' : ''}</span>`;
  if (!ehMov(l)) s += '<span class="selo interno">movimento interno</span>';
  return s;
}
function tabelaLanc(lista, op = {}) {
  if (!lista.length) return '<div class="vazio">Nenhum lançamento com esses filtros.</div>';
  const lim = op.limite || 400;
  const linhas = lista.slice(0, lim).map(l => {
    const v = op.valorBruto ? l.valor : valorDe(l);
    const fatura = l.cartao && l.mesPag !== l.mes ? 'fatura de ' + nomeMes(l.mesPag) : '';
    const sl = selos(l);
    // No celular a categoria e a conta descem para baixo da descricao (as colunas somem).
    return `<tr${editavel(l) ? ` class="editavel" data-id="${esc(l.id)}" tabindex="0"` : ''}><td class="num fraco">${dataBR(l.data)}</td><td>${esc(l.desc)}<span class="sub-cel"><span class="so-cat">${esc(l.cat)} · </span>${esc(l.conta)}${fatura ? ' · ' + fatura : ''}</span>${sl ? `<span class="selos">${sl}</span>` : ''}</td><td class="c-cat">${esc(l.cat)}</td><td class="pequeno c-conta">${esc(l.conta)}${fatura ? `<br><span class="fraco">${fatura}</span>` : ''}</td><td class="v ${v > 0 ? 'pos' : 'neg'}">${fmt(v)}</td></tr>`;
  }).join('');
  const ent = soma(lista, l => Math.max(0, op.valorBruto ? l.valor : valorDe(l))), sai = soma(lista, l => Math.min(0, op.valorBruto ? l.valor : valorDe(l)));
  return `<div class="rolagem${op.longa ? ' longa' : ''}" style="max-height:${op.altura || 560}px"><table class="tabela"><thead><tr><th>Data</th><th>Descrição</th><th class="c-cat">Categoria</th><th class="c-conta">Conta</th><th class="v">Valor</th></tr></thead><tbody>${linhas}</tbody>
  <tfoot><tr><td colspan="2">${lista.length} lançamentos${lista.length > lim ? `, mostrando ${lim}` : ''} · entradas ${fmt(ent)} · saídas ${fmt(-sai)}</td><td class="c-cat"></td><td class="c-conta"></td><td class="v">${fmt(ent + sai)}</td></tr></tfoot></table></div>`;
}

/* Visao geral */
// O que sai num mes, pelo mes em que o dinheiro sai: o que ja saiu (contas pagas e a parte paga das faturas)
// e o que ainda vai sair (faturas abertas, boletos e contas a pagar). Mesma regra dos cartoes e da projecao.
function detalheMes(M, f = E.f) {
  const fa = { ...f, sit: 'ambos' };
  const saiu = [], vai = [];
  for (const l of U) {
    if (l.tipo !== 'despesa' || !passa(l, fa, { ignorarSit: true })) continue;
    if (l.cartao) {
      if (l.mesPag !== M) continue;
      const v = -valorDe(l, fa), pend = M >= MES_ATUAL && !l.faturaPaga ? fatorFat(l) : 0;
      if (v * (1 - pend) > 0.005) saiu.push({ l, v: v * (1 - pend) });
      if (v * pend > 0.005) vai.push({ l, v: v * pend });
    } else {
      if (l.mes !== M) continue;
      const v = -valorDe(l, fa); if (v <= 0.005) continue;
      if (l.pago && !l.sintetico) saiu.push({ l, v });
      else if (M >= MES_ATUAL) vai.push({ l, v });
    }
  }
  return { saiu, vai, saiuT: soma(saiu, x => x.v), vaiT: soma(vai, x => x.v) };
}
// Lista do detalhe: faturas agrupadas por cartao (abrem para ver os itens) e contas uma a uma.
const linhaItem = (x, comData = true) => `<div class="saida${editavel(x.l) ? ' editavel' : ''}"${editavel(x.l) ? ` data-id="${esc(x.l.id)}" tabindex="0"` : ''}><span class="sd-data">${comData ? dataBR(x.l.data).slice(0, 5) : ''}</span><span class="sd-desc">${esc(x.l.desc)}<small>${esc(x.l.cat)} · ${esc(x.l.conta.replace(' (cartão)', ''))}${x.l.parcela ? ' · parcela ' + esc(x.l.parcela) : ''}${x.l.sintetico || x.l.estimado ? ' · previsto' : ''}</small></span><span class="sd-v">${fmt(x.v)}</span></div>`;
function listaSaida(itens, modo = '') {
  if (modo === 'valor') return itens.length ? '<div class="saidas">' + itens.slice().sort((a, b) => b.v - a.v).map(x => linhaItem(x)).join('') + '</div>' : '<div class="vazio">Nada.</div>';
  if (modo === 'cat') {
    const cats = new Map();
    for (const x of itens) { const k = x.l.catK; if (!cats.has(k)) cats.set(k, { nome: x.l.cat, itens: [], v: 0 }); const c = cats.get(k); c.itens.push(x); c.v += x.v; }
    const tot = soma(itens, x => x.v) || 1;
    const lista = [...cats.values()].sort((a, b) => b.v - a.v);
    if (!lista.length) return '<div class="vazio">Nada.</div>';
    return '<div class="saidas">' + lista.map(c => `<details class="saida fat cat"><summary><span class="sd-data sd-ico">${icoCat(c.nome)}</span><span class="sd-desc">${esc(c.nome)}<small>${c.itens.length} ${c.itens.length === 1 ? 'item' : 'itens'} · ${Math.round(c.v / tot * 100)}%</small><i class="sd-barra" style="width:${c.v / lista[0].v * 100}%"></i></span><span class="sd-v">${fmt0(c.v)}</span></summary>
       <div class="sd-itens">${c.itens.sort((a, b) => b.v - a.v).map(i => `<div class="sd-item${editavel(i.l) ? ' editavel' : ''}"${editavel(i.l) ? ` data-id="${esc(i.l.id)}"` : ''}><span>${esc(i.l.desc)}<small>${dataBR(i.l.data).slice(0, 5)} · ${esc(i.l.conta.replace(' (cartão)', ''))}${i.l.parcela ? ' · parcela ' + esc(i.l.parcela) : ''}</small></span><span class="sd-v">${fmt(i.v)}</span></div>`).join('')}</div></details>`).join('') + '</div>';
  }
  const grupos = new Map(), soltos = [];
  for (const x of itens) {
    if (x.l.cartao) {
      const vence = x.l.fat ? (x.l.fat.vence_real || x.l.fat.vence) : x.l.data;
      const k = x.l.conta + '|' + vence;
      if (!grupos.has(k)) grupos.set(k, { conta: x.l.conta.replace(' (cartão)', ''), vence, itens: [], v: 0 });
      const g = grupos.get(k); g.itens.push(x); g.v += x.v;
    } else soltos.push(x);
  }
  const linhas = [...[...grupos.values()].map(g => ({ data: g.vence, g })), ...soltos.map(x => ({ data: x.l.data, x }))].sort((a, b) => a.data.localeCompare(b.data));
  if (!linhas.length) return '<div class="vazio">Nada.</div>';
  return '<div class="saidas">' + linhas.map(({ g, x }) => g
    ? `<details class="saida fat"><summary><span class="sd-data">${dataBR(g.vence).slice(0, 5)}</span><span class="sd-desc">Fatura ${esc(g.conta)}<small>${g.itens.length} ${g.itens.length === 1 ? 'item' : 'itens'}</small></span><span class="sd-v">${fmt0(g.v)}</span></summary>
       <div class="sd-itens">${g.itens.sort((a, b) => b.v - a.v).map(i => `<div class="sd-item${editavel(i.l) ? ' editavel' : ''}"${editavel(i.l) ? ` data-id="${esc(i.l.id)}"` : ''}><span>${esc(i.l.desc)}<small>${esc(i.l.cat)}${i.l.parcela ? ' · parcela ' + esc(i.l.parcela) : ''}</small></span><span class="sd-v">${fmt(i.v)}</span></div>`).join('')}</div></details>`
    : `<div class="saida${editavel(x.l) ? ' editavel' : ''}"${editavel(x.l) ? ` data-id="${esc(x.l.id)}" tabindex="0"` : ''}><span class="sd-data">${dataBR(x.l.data).slice(0, 5)}</span><span class="sd-desc">${esc(x.l.desc)}<small>${esc(x.l.cat)} · ${esc(x.l.conta)}${x.l.sintetico || x.l.estimado ? ' · previsto' : ''}</small></span><span class="sd-v">${fmt0(x.v)}</span></div>`).join('') + '</div>';
}
// Ritmo por categoria: o mes escolhido contra a media dos 3 meses de base, na mesma conta do card de ritmo.
// Mes futuro: as categorias de dia a dia viram uma linha so, porque o dia a dia e sempre a media estimada.
function ritmoCats(foco, dm, diaFoco, base3, real) {
  const avg = {}, dd = {}, foc = {}, itens = {}, n = base3.length || 1, DIA = '__dia';
  for (const l of real) if (l.tipo === 'despesa' && base3.includes(mesDe(l))) {
    const v = -valorDe(l) / n; avg[l.catK] = (avg[l.catK] || 0) + v;
    if (ehDiaADia(l)) dd[l.catK] = (dd[l.catK] || 0) + v;
  }
  for (const x of foco < MES_ATUAL ? dm.saiu : dm.saiu.concat(dm.vai)) { const k = x.l.catK; foc[k] = (foc[k] || 0) + x.v; (itens[k] = itens[k] || []).push(x); }
  if (foco > MES_ATUAL) {
    for (const k of Object.keys(avg)) if ((dd[k] || 0) > avg[k] * 0.5) { avg[DIA] = (avg[DIA] || 0) + avg[k]; foc[DIA] = (foc[DIA] || 0) + (foc[k] || 0); itens[DIA] = (itens[DIA] || []).concat(itens[k] || []); delete avg[k]; delete foc[k]; delete itens[k]; }
    foc[DIA] = (foc[DIA] || 0) + diaFoco;
  }
  return [...new Set([...Object.keys(avg), ...Object.keys(foc)])].map(k => ({ k, dia: k === DIA, nome: k === DIA ? 'Dia a dia (estimado)' : nomeCatK(k), a: foc[k] || 0, m: avg[k] || 0, d: (foc[k] || 0) - (avg[k] || 0),
    itens: itens[k] || [], top: (itens[k] || []).slice().sort((p, q) => q.v - p.v)[0] })).filter(r => r.a > 0.5 || r.m > 0.5);
}
const COR_DIA_EST = '#e6dfcc';
function telaGeral(el) {
  const f = E.f, jan = janela({ ...f, sit: 'real' });
  const real = U.filter(l => passa(l, { ...f, sit: 'real' }));
  const pm = porMes(real);
  const g = ym => (pm[ym] || {}).gasto || 0, r = ym => (pm[ym] || {}).ganho || 0;
  const comp = jan.completos.length ? jan.completos : faixa(somaMes(MES_ATUAL, -3), somaMes(MES_ATUAL, -1)).filter(m => m >= PRIMEIRO_MES);
  const mediaGasto = media(comp.map(g)), mediaGanho = media(comp.map(r));
  const proj = projecao();
  const renda = rendaMedia();

  // Ritmo: gasto ate hoje neste mes contra a media dos meses anteriores no mesmo dia.
  const ateDia = ym => soma(real.filter(l => l.tipo === 'despesa' && mesDe(l) === ym && +l.data.slice(8, 10) <= DIA_HOJE && l.mes === ym), l => -valorDe(l));
  const ritmoMedio = media(comp.map(ateDia));
  const gastoAgora = g(MES_ATUAL);
  const dRitmo = ritmoMedio ? gastoAgora / ritmoMedio - 1 : 0;
  const prox = somaMes(MES_ATUAL, 1);
  const compProx = proj.r[prox].total;
  const mesCurto = MESES[+MES_ATUAL.slice(5) - 1];
  const ganhoAgora = r(MES_ATUAL), resultado = ganhoAgora - gastoAgora;
  const resta = proj.r[MES_ATUAL];
  // Mes escolhido no seletor (ou clicando no grafico). Sem escolha, o mes atual.
  const limiteMes = E.f.regime === 'fatura' ? HORIZONTE : MES_ATUAL;
  const foco = E.s.m && E.s.m <= limiteMes && E.s.m >= PRIMEIRO_MES ? E.s.m : MES_ATUAL;
  const passado = foco < MES_ATUAL, outroMes = foco !== MES_ATUAL;
  const compFoco = comp.filter(m => m !== foco);
  const medGastoFoco = media(compFoco.map(g)), medGanhoFoco = media(compFoco.map(r));
  const dGasto = medGastoFoco ? g(foco) / medGastoFoco - 1 : 0, dGanho = medGanhoFoco ? r(foco) / medGanhoFoco - 1 : 0;
  const mesesSel = faixa(PRIMEIRO_MES, MES_ATUAL).reverse();
  const ladoG = ladoAtual();
  // Modo caixa (padrao): quanto sai da conta no mes, pagando faturas, boletos e contas.
  const caixa = E.f.regime === 'fatura';
  const verboGasto = caixa ? 'Saiu' : 'Gastou', palavraGasto = caixa ? 'Pago' : 'Gasto';
  // Ja saiu no mes: contas pagas (fora cartao) + a parte ja paga das faturas que vencem no mes.
  const jaSaiu = soma(U.filter(l => l.tipo === 'despesa' && passa(l, { ...f, sit: 'ambos' }) && (l.cartao ? l.mesPag === MES_ATUAL : (l.mes === MES_ATUAL && l.pago && !l.sintetico))), l => -valorDe(l) * (l.cartao ? 1 - fatorFat(l) : 1));
  const vaiSairMes = jaSaiu + resta.previsao;
  const saldoMes = ganhoAgora - vaiSairMes;
  // Ritmo: o que ja saiu no mes + o que ja esta contratado para sair (faturas, parcelas, fixos),
  // contra a media do que saiu nos ultimos 3 meses completos.
  const ult3 = comp.filter(m => m < MES_ATUAL).slice(-3);
  const media3 = media(ult3.map(g));
  const ritmoTotal = jaSaiu + resta.total;
  const ritmoPct = media3 ? ritmoTotal / media3 - 1 : 0;
  const sobraTexto = (prev) => renda - prev >= 0 ? 'Sobram ' + fmt0(renda - prev) + ' da renda média.' : 'Passa da renda média em ' + fmt0(prev - renda) + '.';

  const futuros = faixa(somaMes(MES_ATUAL, 1), somaMes(MES_ATUAL, 3));
  const meses = jan.meses.concat(futuros);
  const seletor = `<div class="barra-mes"><label for="sel-m">Mês</label><select id="sel-m" class="campo">${faixa(PRIMEIRO_MES, limiteMes).reverse().map(m => `<option value="${m === MES_ATUAL ? '' : m}"${m === foco ? ' selected' : ''}>${cap(nomeMesLongo(m))}${m === MES_ATUAL ? ' (este mês)' : m > MES_ATUAL ? ' (previsão)' : ''}</option>`).join('')}</select>${outroMes ? '<button class="botao" id="volta-mes">Voltar para este mês</button>' : ''}</div>`;
  const cartoesPassado = `
  <div class="sinais">
    <div class="sinal destaque"><span>Resultado de ${nomeMes(foco)}</span><strong class="${r(foco) - g(foco) < 0 ? 'negativo' : ''}">${r(foco) - g(foco) < 0 ? '-' : ''}${fmt0(Math.abs(r(foco) - g(foco)))}</strong>
      <small>Entrou <b class="cor-ganho">${fmt0(r(foco))}</b> e ${caixa ? 'saiu' : 'gastou'} <b class="cor-gasto">${fmt0(g(foco))}</b> (${caixa ? 'pelo mês em que pagou' : 'pela data da compra'}).</small></div>
    <div class="sinal"><span>Ganho em ${nomeMes(foco)}</span><strong class="pos">${fmt0(r(foco))}</strong><small>Média dos outros meses: ${fmt0(medGanhoFoco)} <span class="${dGanho < 0 ? 'delta-mais' : 'delta-menos'}">(${pct(dGanho)})</span></small></div>
    <div class="sinal"><span>${caixa ? 'Saiu' : 'Gasto'} em ${nomeMes(foco)}</span><strong class="gasto">${fmt0(g(foco))}</strong><small>Média dos outros meses: ${fmt0(medGastoFoco)} <span class="${dGasto > 0 ? 'delta-mais' : 'delta-menos'}">(${pct(dGasto)})</span></small></div>
    <button class="sinal clicavel" id="ver-lanc-mes"><span>Lançamentos de ${nomeMes(foco)}</span><strong>${real.filter(l => mesDe(l) === foco).length}</strong><small>Toque para ver a lista completa do mês.</small></button>
  </div>`;
  // Qualquer mes no mesmo formato: o que saiu, o que falta sair, o dia a dia que ainda vem e quanto entrou.
  const futuro = foco > MES_ATUAL;
  const dm = detalheMes(foco);
  const diaFoco = foco >= MES_ATUAL && proj.r[foco] ? proj.r[foco].diaadia : 0;
  const totalFoco = dm.saiuT + dm.vaiT + diaFoco;
  const entrouFoco = futuro ? renda : r(foco);
  const saldoFoco = entrouFoco - totalFoco;
  const mf = nomeMes(foco);
  const base3 = (foco > MES_ATUAL ? faixa(somaMes(MES_ATUAL, -3), somaMes(MES_ATUAL, -1)) : faixa(somaMes(foco, -3), somaMes(foco, -1))).filter(m => m >= PRIMEIRO_MES);
  const med3 = media(base3.map(g));
  const compara = foco === MES_ATUAL ? dm.saiuT + dm.vaiT : foco < MES_ATUAL ? dm.saiuT : totalFoco;
  const pctFoco = med3 ? compara / med3 - 1 : 0;
  const proxFoco = somaMes(foco, 1);
  const temProx = foco >= MES_ATUAL && proj.r[proxFoco];
  const dvMes = foco === MES_ATUAL ? (E.s.dv || '') : '';
  const doMes = ['valor', 'cat'].includes(E.s.do) ? E.s.do : '';
  const catsDet = new Map(); for (const x of dm.saiu.concat(dm.vai)) { const c = catsDet.get(x.l.catK) || { nome: x.l.cat, v: 0 }; c.v += x.v; catsDet.set(x.l.catK, c); }
  const dcMes = E.s.dc && catsDet.has(E.s.dc) ? E.s.dc : '';
  const porCatDet = xs => dcMes ? xs.filter(x => x.l.catK === dcMes) : xs;
  const saiuDet = porCatDet(dm.saiu), vaiDet = porCatDet(dm.vai), diaDet = dcMes ? 0 : diaFoco;
  const filtrosDet = `<div class="det-filtros"><span class="vista" role="group" aria-label="Ordem">${[['', 'Por data'], ['valor', 'Maior valor'], ['cat', 'Por categoria']].map(([v, t]) => `<button data-do="${v}" aria-pressed="${doMes === v}">${t}</button>`).join('')}</span><label class="det-cat"><span>Categoria</span><select id="det-cat" class="campo"><option value="">Todas</option>${[...catsDet.entries()].sort((a, b) => b[1].v - a[1].v).map(([k, c]) => `<option value="${esc(k)}"${k === dcMes ? ' selected' : ''}>${esc(c.nome)} (${fmt0(c.v)})</option>`).join('')}</select></label>${dcMes ? '<button class="botao" id="det-cat-limpa">Limpar</button>' : ''}</div>`;
  const mostraSaiu = foco <= MES_ATUAL && dvMes !== 'vai', mostraVai = foco >= MES_ATUAL && dvMes !== 'saiu';
  const legT = [[dm.saiuT, 't-saiu', foco < MES_ATUAL ? 'Saiu' : 'Já saiu'], [dm.vaiT, 't-contr', 'Contratado'], [diaFoco, 't-dia', 'Dia a dia']].filter(([v]) => v > 0.5);
  const cartoesMes = `
  <div class="sinais caixa">
    <button class="sinal destaque clicavel ${saldoFoco < 0 ? 'perda' : 'sobra'}${E.s.det === '1' ? ' aberto' : ''}" id="abre-mes" aria-expanded="${E.s.det === '1'}"><span>${foco < MES_ATUAL ? 'Saiu em' : 'Vai sair em'} ${mf}${futuro ? ' (previsão)' : ''}<em class="abre-dica">${E.s.det === '1' ? 'Fechar detalhe' : foco < MES_ATUAL ? 'Ver o que saiu' : futuro ? 'Ver o que vai sair' : 'Ver o que saiu e o que vai sair'}</em></span><strong>${fmt0(totalFoco)}</strong>
      <span class="trilha" aria-hidden="true">${legT.map(([v, c]) => `<i class="${c}" style="width:${totalFoco ? v / totalFoco * 100 : 0}%"></i>`).join('')}</span>
      <small class="trilha-leg">${legT.map(([v, c, t]) => `<span><i class="${c}"></i>${t} ${fmt0(v)}</span>`).join('')}</small>
      <span class="entrou"><span><em>${futuro ? 'Renda média' : 'Entrou em ' + mf}</em><b>${fmt0(entrouFoco)}</b></span><span><em>${saldoFoco < 0 ? (foco < MES_ATUAL ? 'Faltou' : 'Falta cobrir') : (foco < MES_ATUAL ? 'Sobrou' : 'Sobra')}</em><b>${saldoFoco < 0 ? '-' : ''}${fmt0(Math.abs(saldoFoco))}</b></span></span></button>
    <button class="sinal clicavel${E.s.rit === '1' ? ' aberto' : ''}" id="abre-rit" aria-expanded="${E.s.rit === '1'}"><span>${foco === MES_ATUAL ? 'Ritmo atual de ' + mf : mf + ' contra a média'}<em class="abre-dica">${E.s.rit === '1' ? 'Fechar' : 'Ver o que subiu e o que caiu'}</em></span><strong class="${pctFoco > 0.005 ? 'gasto' : 'pos'}">${med3 ? pct(pctFoco) : 'sem base'}</strong><small>${foco === MES_ATUAL ? `${fmt0(compara)} já saiu ou está contratado.` : foco < MES_ATUAL ? `Saiu ${fmt0(compara)}.` : `Previsão de ${fmt0(compara)}.`} Média de ${base3.length} ${base3.length === 1 ? 'mês' : 'meses'}${foco < MES_ATUAL ? ' antes' : ''}: ${fmt0(med3)}.</small></button>
    ${temProx ? `<button class="sinal clicavel" id="ir-prox-mes"><span>Vai sair em ${nomeMes(proxFoco)}</span><strong>${fmt0(proj.r[proxFoco].previsao)}</strong><small>${fmt0(proj.r[proxFoco].total)} contratados + ${fmt0(proj.r[proxFoco].diaadia)} de dia a dia.</small></button>`
      : `<button class="sinal clicavel" id="ver-lanc-mes"><span>Lançamentos de ${mf}</span><strong>${real.filter(l => mesDe(l) === foco).length}</strong><small>Toque para ver a lista completa do mês.</small></button>`}
  </div>
  ${E.s.det === '1' ? `<section class="cartao det-mes"><header><div><span class="sobretitulo">${cap(nomeMesLongo(foco))}</span><h2>${foco < MES_ATUAL ? 'O que saiu' : !mostraSaiu ? 'O que ainda vai sair' : !mostraVai ? 'O que já saiu' : 'O que já saiu e o que vai sair'}</h2><p>Pelo dia em que o dinheiro sai. Fatura abre para mostrar os itens; toque num item para corrigir.</p></div><div class="det-acoes">${foco === MES_ATUAL ? `<span class="vista">${[['', 'Tudo'], ['saiu', 'Já saiu'], ['vai', 'Só o que vai vir']].map(([v, t]) => `<button data-dv="${v}" aria-pressed="${dvMes === v}">${t}</button>`).join('')}</span>` : ''}<button class="botao" id="fecha-det">Fechar</button></div></header>
    ${filtrosDet}
    <div class="det-cols${!(mostraSaiu && mostraVai) || !vaiDet.length && !diaDet ? ' uma' : ''}">
      ${mostraSaiu ? `<div><h3>${foco < MES_ATUAL ? 'Saiu' : 'Já saiu'} <b>${fmt0(soma(saiuDet, x => x.v))}</b></h3>${listaSaida(saiuDet, doMes)}</div>` : ''}
      ${mostraVai ? `<div><h3>Vai sair <b>${fmt0(soma(vaiDet, x => x.v) + diaDet)}</b></h3>${listaSaida(vaiDet, doMes)}${diaDet > 0.5 ? `<div class="saida dia"><span class="sd-data"></span><span class="sd-desc">Dia a dia que ainda vem (estimado)<small>Mercado, lanches, transporte e parecidos: o típico de um mês, menos o que já foi.</small></span><span class="sd-v">${fmt0(diaFoco)}</span></div>` : ''}</div>` : ''}
    </div></section>` : ''}
  ${E.s.rit === '1' ? (() => {
    const rc = ritmoCats(foco, dm, diaFoco, base3, real);
    const subiu = rc.filter(x => x.d > 30).sort((a, b) => b.d - a.d).slice(0, 3), caiu = rc.filter(x => x.d < -30).sort((a, b) => a.d - b.d).slice(0, 3);
    const item = x => `<b>${esc(x.nome)}</b> (${x.d > 0 ? '+' : '-'}${fmt0(Math.abs(x.d))}${x.d > 0 && x.top && x.top.v > x.d * 0.4 ? `, puxado por ${esc(x.top.l.desc.replace(/\s*\(.*$/, '').slice(0, 42))} de ${fmt0(x.top.v)}` : ''})`;
    const juntar = arr => arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + ' e ' + arr[arr.length - 1];
    const texto = !med3 ? 'Sem meses anteriores para comparar.' : `${cap(mf)} está <b>${Math.round(Math.abs(pctFoco) * 100)}% ${pctFoco >= 0 ? 'acima' : 'abaixo'}</b> da média de ${base3.length} ${base3.length === 1 ? 'mês' : 'meses'} (${fmt0(compara)} contra ${fmt0(med3)}).`
      + (subiu.length ? ` Aumentou: ${juntar(subiu.map(item))}.` : ' Nenhuma categoria subiu de forma relevante.')
      + (caiu.length ? ` Diminuiu: ${juntar(caiu.map(item))}.` : ' Nenhuma categoria caiu de forma relevante.')
      + (foco === MES_ATUAL ? ' O mês ainda não acabou: o dia a dia que falta não entra nessa conta.' : foco > MES_ATUAL ? ' O dia a dia é sempre a média estimada, então a diferença vem do que já está contratado.' : '');
    const ordem = rc.slice().sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const dif = d => Math.abs(d) < 0.5 ? '<span class="fraco">igual</span>' : `<span class="${d > 0 ? 'delta-mais' : 'delta-menos'}">${d > 0 ? '+' : '-'}${fmt0(Math.abs(d))}</span>`;
    const listaCat = x => {
      const its = x.itens.slice().sort((a, b) => a.l.data.localeCompare(b.l.data) || b.v - a.v);
      const pe = x.dia && diaFoco > 0.5 ? `<div class="sd-item"><span>Dia a dia que ainda vem (estimado)<small>Mercado, lanches, transporte e parecidos: a média de um mês, menos o que já foi.</small></span><span class="sd-v">${fmt(diaFoco)}</span></div>` : '';
      return `<div class="rit-lista">${its.length ? its.map(i => { const vai = dm.vai.includes(i); return `<div class="sd-item${editavel(i.l) ? ' editavel' : ''}"${editavel(i.l) ? ` data-id="${esc(i.l.id)}" tabindex="0"` : ''}><span><span class="fraco">${dataBR(i.l.data).slice(0, 5)}</span> ${esc(i.l.desc)}<small>${x.dia ? esc(i.l.cat) + ' · ' : ''}${esc(i.l.conta)}${i.l.parcela ? ' · parcela ' + esc(i.l.parcela) : ''}${vai ? ' · ainda vai sair' : ''}</small></span><span class="sd-v">${fmt(i.v)}</span></div>`; }).join('') : (pe ? '' : '<div class="vazio">Nada lançado nesta categoria no mês.</div>')}${pe}<p class="nota">Média dos ${base3.length} meses anteriores: ${fmt0(x.m)}.</p></div>`;
    };
    const tab = lista => `<div class="rolagem sem-borda"><table class="tabela cmp-tab"><thead><tr><th>Categoria</th><th class="v">${foco < MES_ATUAL ? 'Saiu em' : 'Em'} ${mf}</th><th class="v">Média</th><th class="v">Diferença</th></tr></thead><tbody>${lista.map(x => `<tr class="rit-linha" tabindex="0" aria-expanded="false"><td><span class="nome-ico"><i class="seta"></i>${x.dia ? '' : icoCat(x.nome)}${esc(x.nome)}<small class="fraco"> ${x.itens.length} ${x.itens.length === 1 ? 'lançamento' : 'lançamentos'}</small></span></td><td class="v">${fmt0(x.a)}</td><td class="v fraco">${fmt0(x.m)}</td><td class="v">${dif(x.d)}</td></tr><tr class="rit-itens" hidden><td colspan="4">${listaCat(x)}</td></tr>`).join('')}</tbody></table></div>`;
    return `<section class="cartao rit-mes"><header><div><span class="sobretitulo">${foco === MES_ATUAL ? 'Ritmo atual de ' + mf : cap(mf) + ' contra a média'}</span><h2>O que subiu e o que caiu</h2><p class="rit-texto">${texto}</p></div><button class="botao" id="fecha-rit">Fechar</button></header>
      <h3 class="cmp-sub">Maiores diferenças</h3>${tab(ordem.slice(0, 8))}${ordem.length > 8 ? `<details class="dobra"><summary>Todas as ${ordem.length} categorias</summary>${tab(ordem)}</details>` : ''}</section>`;
  })() : ''}
`;
  el.innerHTML = seletor + (caixa ? cartoesMes : passado ? cartoesPassado : `
  <div class="sinais">
    <div class="sinal destaque"><span>Resultado de ${mesCurto} até hoje</span><strong class="${resultado < 0 ? 'negativo' : ''}">${resultado < 0 ? '-' : ''}${fmt0(Math.abs(resultado))}</strong>
      <small>Ganhou <b class="cor-ganho">${fmt0(ganhoAgora)}</b> e gastou <b class="cor-gasto">${fmt0(gastoAgora)}</b> (pela data da compra). Ganho médio por mês: ${fmt0(mediaGanho)}.</small></div>
    <div class="sinal"><span>Ganho em ${mesCurto} até hoje</span><strong class="pos">${fmt0(ganhoAgora)}</strong><small>Média mensal: ${fmt0(mediaGanho)}.</small></div>
    <div class="sinal"><span>Gasto em ${mesCurto} até dia ${DIA_HOJE}</span><strong class="gasto">${fmt0(gastoAgora)}</strong>
      <small>No mesmo ponto dos meses anteriores: ${fmt0(ritmoMedio)} <span class="${dRitmo > 0 ? 'delta-mais' : 'delta-menos'}">(${pct(dRitmo)})</span></small></div>
    <button class="sinal clicavel" id="ir-resta"><span>Ainda vai sair em ${mesCurto}</span><strong>${fmt0(resta.previsao)}</strong><small>${fmt0(resta.total)} em faturas, parcelas e boletos + ${fmt0(resta.diaadia)} de dia a dia (estimado), pelo dia em que o dinheiro sai.</small></button>
  </div>`) + `
  <section class="cartao"><header><div><span class="sobretitulo">Gasto x ganho</span><h2>Mês a mês, com o que já está comprometido</h2>
    <p>Listrado: previsão (contratado + dia a dia médio). Clique num mês.</p></div><button class="botao" id="ir-prox">Ver próximos meses</button></header>
    <div id="g-geral"></div>
    <details class="dobra"><summary>Contratado nos próximos 3 meses</summary><div id="mini-proj"></div></details></section>
  <section class="cartao" id="painel-mes"><header><div><h2 id="tit-painel"></h2><p id="sub-painel"></p></div>
    <span class="vista"><button data-ladog="gasto" aria-pressed="${ladoG === 'gasto'}">Gastos</button><button data-ladog="ganho" aria-pressed="${ladoG === 'ganho'}">Ganhos</button></span></header>
    <div class="painel-mes"><div id="rosca"></div><div id="top-cats"></div></div></section>
  <div id="cat-mes"></div>
  <section class="cartao"><header><div><span class="sobretitulo">Evolução por categoria</span><h2>${ladoG === 'gasto' ? (caixa ? 'Saídas' : 'Gastos') : 'Entradas'} de cada categoria, mês a mês</h2><p>Escala própria em cada quadro. Tracejado: média. Toque para ver a categoria.</p></div></header>
    <div id="evol-geral" class="evolucao"></div></section>
  <section class="cartao" id="comparar"></section>`;

  grafico($('#g-geral'), {
    titulo: 'Gasto e ganho por mês', meses, sel: outroMes ? foco : '', altura: 230,
    divisor: futuros[0], divisorTexto: 'projeção',
    series: [
      { id: 'ganho', label: 'Ganho', cor: COR.ganho, val: ym => ym > MES_ATUAL ? 0 : r(ym) },
      { id: 'gasto', label: 'Gasto (listrado: previsão)', cor: COR.gasto, val: ym => ym > MES_ATUAL ? proj.r[ym].previsao : g(ym), hachura: ym => ym > MES_ATUAL },
    ].filter(s => f.mov === 'tudo' || s.id === f.mov),
    linhas: f.mov === 'gasto' ? [{ label: 'Gasto médio', cor: COR.media, val: () => mediaGasto, reta: true, tracejada: true, rotulo: 'média ' + curto(mediaGasto) }] : [{ label: 'Ganho médio', cor: COR.ganho, val: () => mediaGanho, reta: true, tracejada: true, rotulo: 'média ' + curto(mediaGanho) }],
    rotuloLinhas: true,
    rotulos: f.mov !== 'tudo' ? (ym => ym > MES_ATUAL && f.mov === 'ganho' ? null : curto(f.mov === 'ganho' ? r(ym) : ym > MES_ATUAL ? proj.r[ym].previsao : g(ym)).replace('R$ ', '')) : ym => ym > MES_ATUAL ? null : (ym === MES_ATUAL ? null : (r(ym) - g(ym) >= 0 ? '+' : '−') + curto(Math.abs(r(ym) - g(ym))).replace('R$ ', '')),
    dica: ym => ym > MES_ATUAL
      ? `<b>${nomeMesLongo(ym)} (projeção)</b>${TIPOS_PROJ.map(t => linhaDica(t.cor, t.label, proj.r[ym][t.id])).join('')}${linhaDica(COR_DIA, 'Dia a dia (média)', proj.r[ym].diaadia)}<div class="rod">${linhaDica(null, 'Previsão de gasto', proj.r[ym].previsao)}${linhaDica(null, 'Renda média', renda)}${proj.aReceber[ym] ? linhaDica(null, 'A receber de terceiros', proj.aReceber[ym]) : ''}</div>`
      : `<b>${nomeMesLongo(ym)}${ym === MES_ATUAL ? ' (até hoje)' : ''}</b>${linhaDica(COR.ganho, 'Ganho', r(ym))}${linhaDica(COR.gasto, 'Gasto', g(ym))}<div class="rod">${linhaDica(null, 'Sobra', r(ym) - g(ym))}${linhaDica(null, 'Gasto médio', mediaGasto)}</div>`,
    aoClicar: ym => !caixa && ym > MES_ATUAL ? irPara('proximos', {}, { m: ym }) : mudaSel({ m: ym === foco || ym === MES_ATUAL ? '' : ym }),
  });

  // Painel do mes: categorias de gasto ou de ganho, com rosca, ranking, filtro e evolucao.
  const tipoG = ladoG === 'gasto' ? 'despesa' : 'receita', sinalG = ladoG === 'gasto' ? -1 : 1;
  const porCat = {}, medCat = {}, serieCat = {};
  for (const l of real) if (l.tipo === tipoG) {
    const m = mesDe(l), v = sinalG * valorDe(l), k = l.catK;
    serieCat[k] = serieCat[k] || {}; serieCat[k][m] = (serieCat[k][m] || 0) + v;
    if (m === foco) porCat[k] = (porCat[k] || 0) + v;
    // Mes atual: media ate o mesmo dia, para nao comparar meio mes com o mes inteiro.
    // Mes passado: media mensal cheia dos outros meses.
    if (passado || caixa) { if (compFoco.includes(m)) medCat[k] = (medCat[k] || 0) + v / compFoco.length; }
    else if (comp.includes(m) && +l.data.slice(8, 10) <= DIA_HOJE) medCat[k] = (medCat[k] || 0) + v / comp.length;
  }
  const comoCard = caixa && ladoG === 'gasto';
  let diaPainel = 0;
  if (comoCard) {
    for (const k of Object.keys(porCat)) delete porCat[k];
    for (const x of dm.saiu.concat(dm.vai)) porCat[x.l.catK] = (porCat[x.l.catK] || 0) + x.v;
    diaPainel = diaFoco;
  } else if (ladoG === 'ganho' && foco > MES_ATUAL) {
    for (const l of U) if (l.tipo === 'receita' && passa(l, f, { ignorarSit: true }) && mesDe(l) === foco) porCat[l.catK] = (porCat[l.catK] || 0) + valorDe(l);
  }
  const ordem = Object.entries(porCat).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const totalCats = soma(ordem, ([, v]) => v), totalMes = totalCats + diaPainel;
  const catSel = E.s.c || '';
  $('#tit-painel').innerHTML = `${ladoG === 'gasto' ? 'Categorias' : 'De onde entrou'} em ${nomeMes(foco)}: <span class="${ladoG === 'gasto' ? 'cor-gasto-t' : 'pos'}">${fmt0(totalMes)}</span>`;
  $('#sub-painel').textContent = (comoCard ? (passado ? 'O que saiu no mês, o mesmo total do card. ' : diaPainel > 0.5 ? `${fmt0(totalCats)} ${foco > MES_ATUAL ? 'contratado' : 'já saiu ou está contratado'} + ${fmt0(diaPainel)} de dia a dia estimado, o mesmo total do card. ` : 'O mesmo total do card. ') : '') + (passado || caixa ? `Comparado com a média dos outros ${compFoco.length} meses.` : `Comparado com o que costuma ter até o dia ${DIA_HOJE}.`);
  // Rosca: as 6 maiores e o resto junto
  const PAL = ['#257de0', '#f47230', '#00b894', '#f2a600', '#7c5cd6', '#d64f8a'];
  const fatias = ordem.slice(0, 6).map(([k, v], i) => ({ k, nome: nomeCatK(k), v, cor: PAL[i] }));
  const resto = soma(ordem.slice(6), ([, v]) => v);
  if (resto > 0.005) fatias.push({ k: '', nome: `Outras ${ordem.length - 6}`, v: resto, cor: '#cfc9bb' });
  if (diaPainel > 0.5) fatias.push({ k: '', nome: 'Dia a dia (estimado)', v: diaPainel, cor: COR_DIA_EST });
  $('#rosca').innerHTML = ordem.length ? rosca(fatias, totalMes, catSel, false) : '';
  const corDe = k => { const i = ordem.findIndex(([x]) => x === k); return i >= 0 && i < 6 ? PAL[i] : '#cfc9bb'; };
  const maxv = Math.max(...ordem.map(([k, v]) => Math.max(v, medCat[k] || 0)), 1);
  const restoN = ordem.length - 8, restoV = soma(ordem.slice(8), ([, v]) => v);
  $('#top-cats').innerHTML = ordem.length ? `<div class="ranking ${ladoG}"><div class="linha-cat curta cab"><span class="nome">Categoria</span><span class="barra"></span><span class="valor">Em ${nomeMes(foco)}</span><span class="delta">x média</span></div>` + ordem.slice(0, 8).map(([k, v]) => {
    const md = medCat[k] || 0, d = md >= 50 ? v / md - 1 : null;
    const ruim = ladoG === 'gasto' ? d > 0.1 : d < -0.1, bom = ladoG === 'gasto' ? d < -0.1 : d > 0.1;
    return `<div class="linha-cat curta${catSel === k ? ' sel' : ''}" data-k="${esc(k)}" title="${Math.round(v / totalMes * 100)}% do total"><span class="nome"><i class="cor-cat" style="background:${corDe(k)}"></i>${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</span>
      <span class="barra"><b style="width:${v / maxv * 100}%"></b>${md ? `<em style="left:${md / maxv * 100}%"></em>` : ''}</span>
      <span class="valor">${fmt0(v)}</span><span class="delta ${d == null ? 'fraco' : ruim ? 'acima' : bom ? 'abaixo' : 'fraco'}">${d == null ? 'novo' : pct(d)}</span></div>`;
  }).join('') + (restoN > 0 ? `<a class="linha-cat curta outras" href="#/categorias?${new URLSearchParams({ lado: ladoG }).toString()}"><span class="nome"><i class="cor-cat" style="background:#cfc9bb"></i>Outras ${restoN} categorias</span><span class="barra"></span><span class="valor">${fmt0(restoV)}</span><span class="delta">ver todas</span></a>` : '') + (diaPainel > 0.5 ? `<div class="linha-cat curta dia-est" title="Mercado, lanches, transporte e parecidos: o típico de um mês, menos o que já foi"><span class="nome"><i class="cor-cat" style="background:${COR_DIA_EST}"></i>Dia a dia que ainda vem</span><span class="barra"></span><span class="valor">${fmt0(diaPainel)}</span><span class="delta">estimado</span></div>` : '') + `</div>` : `<div class="vazio">${ladoG === 'ganho' && foco > MES_ATUAL ? `Nada lançado para entrar em ${nomeMes(foco)} ainda. Renda média: ${fmt0(renda)}.` : `Sem ${ladoG === 'gasto' ? 'gastos' : 'ganhos'} neste mês com esses filtros.`}</div>`;
  const escolheCat = k => mudaSel({ c: !k || k === catSel ? '' : k });
  $$('#painel-mes [data-k]').forEach(e => e.onclick = () => escolheCat(e.dataset.k));
  $$('[data-ladog]', el).forEach(b => b.onclick = () => irPara(E.tela, { mov: E.f.mov === 'tudo' ? 'tudo' : b.dataset.ladog }, { lado: b.dataset.ladog === 'gasto' ? '' : 'ganho', c: '' }, true));

  // Categoria escolhida: evolucao dela e os lancamentos do mes
  if (catSel) {
    const serie = serieCat[catSel] || {};
    const mdCat = compFoco.length ? soma(compFoco, m => serie[m] || 0) / compFoco.length : 0;
    const ls = (comoCard ? dm.saiu.concat(dm.vai).map(x => x.l).filter((l, i, a) => a.indexOf(l) === i) : real).filter(l => l.catK === catSel && l.tipo === tipoG && mesDe(l) === foco).sort((a, b) => b.data.localeCompare(a.data));
    $('#cat-mes').innerHTML = `<section class="cartao"><header><div><span class="sobretitulo">${nomeMesLongo(foco)}</span>
      <h2 class="nome-ico">${icoCat(nomeCatK(catSel))}${esc(nomeCatK(catSel))}: ${fmt0(comoCard ? porCat[catSel] || 0 : serie[foco] || 0)}</h2><p>Média mensal: ${fmt0(mdCat)}. Clique num mês do gráfico para trocar o mês.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="botao" id="tira-cat">Ver todas as categorias</button><button class="botao" id="cat-filtro">Usar como filtro em todas as telas</button></div></header>
      <div id="g-cat-mes"></div>
      <h3 style="font-size:14px;margin:18px 0 10px">Lançamentos de ${nomeMesLongo(foco)} (${ls.length})</h3>${ls.length ? tabelaLanc(ls, { altura: 380 }) : '<div class="vazio">Nada nesta categoria neste mês.</div>'}</section>`;
    grafico($('#g-cat-mes'), {
      titulo: 'Evolução da categoria', meses: jan.meses, sel: foco, altura: 210,
      series: [{ id: 'v', label: nomeCatK(catSel), cor: ladoG === 'gasto' ? COR.gasto : COR.ganho, val: m => serie[m] || 0 }],
      linhas: [{ label: 'Média mensal', cor: COR.media, val: () => mdCat, reta: true, tracejada: true, rotulo: 'média ' + curto(mdCat) }], rotuloLinhas: true,
      rotulos: m => serie[m] ? curto(serie[m]).replace('R$ ', '') : null,
      dica: m => `<b>${nomeMesLongo(m)}</b>${linhaDica(ladoG === 'gasto' ? COR.gasto : COR.ganho, nomeCatK(catSel), serie[m] || 0)}<div class="rod">${linhaDica(null, 'Média mensal', mdCat)}</div>`,
      aoClicar: m => mudaSel({ m: m === MES_ATUAL ? '' : m }),
    });
    $('#tira-cat').onclick = () => mudaSel({ c: '' });
    $('#cat-filtro').onclick = () => irPara('lancamentos', { cat: catSel }, { m: foco });
  }

  // Evolucao por categoria (quadros pequenos), as 9 maiores do periodo
  const doPeriodo = Object.entries(serieCat).map(([k, s]) => [k, soma(jan.meses, m => s[m] || 0)]).filter(([, t]) => t > 0.005).sort((a, b) => b[1] - a[1]).slice(0, 9);
  // No computador os 9 quadros (3 por linha); no celular 6 e um botao para o resto.
  $('#evol-geral').innerHTML = doPeriodo.length ? doPeriodo.map(([k]) => {
    const s = serieCat[k], vals = jan.meses.map(m => s[m] || 0), md = comp.length ? soma(comp, m => s[m] || 0) / comp.length : 0;
    return `<button class="pessoa${catSel === k ? ' sel' : ''}" data-ke="${esc(k)}" style="gap:6px"><div class="evol-topo"><strong class="nome-ico">${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</strong><span class="fraco pequeno">${nomeMes(foco)}: ${fmt0(comoCard ? porCat[k] || 0 : s[foco] || 0)}</span></div>${mini(vals, jan.meses, md, ladoG, foco)}</button>`;
  }).join('') + (doPeriodo.length > 6 ? `<button class="botao ver-mais-evol" id="evol-mais">Ver as ${doPeriodo.length}</button>` : '') : '<div class="vazio">Nada com esses filtros.</div>';
  const em = $('#evol-mais'); if (em) em.onclick = () => $('#evol-geral').classList.add('todas');
  $$('#evol-geral [data-ke]').forEach(e => e.onclick = () => escolheCat(e.dataset.ke));
  if (catSel && E.s.rolar !== '0') { const cm = $('#cat-mes'); if (cm && cm.getBoundingClientRect().top > innerHeight) cm.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  $('#sel-m').onchange = e => mudaSel({ m: e.target.value });
  const vm = $('#volta-mes'); if (vm) vm.onclick = () => mudaSel({ m: '' });
  const vl = $('#ver-lanc-mes'); if (vl) vl.onclick = () => irPara('lancamentos', {}, { m: foco });
  const ir = $('#ir-resta'); if (ir) ir.onclick = () => irPara('proximos', {}, { m: MES_ATUAL });
  const pm2 = $('#ir-prox-mes'); if (pm2) pm2.onclick = () => caixa ? mudaSel({ m: proxFoco === MES_ATUAL ? '' : proxFoco }) : irPara('proximos', {}, { m: prox });
  // Card principal abre e fecha o detalhe do mes (o que ja saiu e o que vai sair).
  const am = $('#abre-mes'); if (am) am.onclick = () => mudaSel({ det: E.s.det === '1' ? '' : '1', rit: '', rolar: '' });
  const ar = $('#abre-rit'); if (ar) ar.onclick = () => mudaSel({ rit: E.s.rit === '1' ? '' : '1', det: '', rolar: '' });
  const fr = $('#fecha-rit'); if (fr) fr.onclick = () => mudaSel({ rit: '' });
  $$('.rit-linha', el).forEach(tr => { const abre = () => { const n = tr.nextElementSibling; n.hidden = !n.hidden; tr.classList.toggle('aberta', !n.hidden); tr.setAttribute('aria-expanded', String(!n.hidden)); };
    tr.onclick = abre; tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abre(); } }; });
  if (E.s.rit === '1') { const rx = $('.rit-mes'); if (rx && rx.getBoundingClientRect().top > innerHeight * 0.6) rx.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  const fd = $('#fecha-det'); if (fd) fd.onclick = () => mudaSel({ det: '', dv: '', do: '', dc: '' });
  $$('[data-do]', el).forEach(b => b.onclick = () => mudaSel({ do: b.dataset.do, rolar: '' }));
  const dcs = $('#det-cat'); if (dcs) dcs.onchange = () => mudaSel({ dc: dcs.value, rolar: '' });
  const dcl = $('#det-cat-limpa'); if (dcl) dcl.onclick = () => mudaSel({ dc: '', rolar: '' });
  $$('[data-dv]', el).forEach(b => b.onclick = () => mudaSel({ dv: b.dataset.dv, rolar: '' }));
  if (E.s.det === '1') { const dx = $('.det-mes'); if (dx && dx.getBoundingClientRect().top > innerHeight * 0.6) dx.scrollIntoView({ block: 'start', behavior: 'smooth' }); }

  // Mini tabela de projecao
  const pm3 = faixa(somaMes(MES_ATUAL, 1), somaMes(MES_ATUAL, 3));
  $('#mini-proj').innerHTML = `<div class="rolagem sem-borda"><table class="tabela"><thead><tr><th>Mês</th>${TIPOS_PROJ.map(t => `<th class="v det">${t.label}</th>`).join('')}<th class="v">Contratado</th><th class="v det">Dia a dia (média)</th><th class="v">Previsão</th><th class="v">Sobra da renda média</th></tr></thead><tbody>
    ${pm3.map(ym => `<tr class="clicavel" data-ym="${ym}"><td>${nomeMes(ym)}</td>${TIPOS_PROJ.map(t => `<td class="v det">${fmt0(proj.r[ym][t.id])}</td>`).join('')}<td class="v">${fmt0(proj.r[ym].total)}</td><td class="v fraco det">${fmt0(proj.r[ym].diaadia)}</td><td class="v"><b>${fmt0(proj.r[ym].previsao)}</b></td><td class="v ${renda - proj.r[ym].previsao >= 0 ? 'pos' : 'devo'}">${fmt0(renda - proj.r[ym].previsao)}</td></tr>`).join('')}</tbody></table></div>
    <details class="dobra"><summary>Como a previsão é feita</summary><p class="nota">Contratado é o que já existe (faturas abertas, parcelas, boletos fixos e previstos). Dia a dia é o gasto típico de um mês (${fmt0(proj.mediaVar)}, mediana dos meses completos) em mercado, lanches, transporte, compras e parecidos, descontado o que já está na fatura do mês. Ficam fora dessa conta as categorias de boletos e contas da casa, compras acima de R$ 1.500 e contas de meses passados ainda marcadas como não pagas.</p></details>`;
  $$('#mini-proj tr[data-ym]').forEach(t => t.onclick = () => irPara('proximos', {}, { m: t.dataset.ym }));
  $('#ir-prox').onclick = () => irPara('proximos');
  compararMeses($('#comparar'), real, ladoG, mesesSel);
}

// Dois meses lado a lado, opcionalmente so ate o mesmo dia (para comparar o mes atual com os anteriores).
function compararMeses(el, real, lado, meses) {
  const a = E.s.ca || MES_ATUAL, b = E.s.cb || somaMes(a, -1);
  const ateDia = E.s.cd !== 'mes';
  // Dia em que o dinheiro conta: no modo fatura, item de cartao conta no vencimento da fatura.
  const dia = l => +(l.cartao && E.f.regime === 'fatura' && l.fat ? (l.fat.vence_real || l.fat.vence) : l.data).slice(8, 10);
  const doMes = m => real.filter(l => mesDe(l) === m && (!ateDia || dia(l) <= DIA_HOJE));
  const res = m => { const ls = doMes(m); const sai = soma(ls.filter(l => l.tipo === 'despesa'), l => -valorDe(l)), ent = soma(ls.filter(l => l.tipo === 'receita'), l => valorDe(l)); const cats = {}; for (const l of ls) if (l.tipo === (lado === 'gasto' ? 'despesa' : 'receita')) cats[l.catK] = (cats[l.catK] || 0) + Math.abs(valorDe(l)); return { sai, ent, saldo: ent - sai, cats, n: ls.length }; };
  const A = res(a), B = res(b);
  const ks = [...new Set([...Object.keys(A.cats), ...Object.keys(B.cats)])].sort((x, y) => Math.max(A.cats[y] || 0, B.cats[y] || 0) - Math.max(A.cats[x] || 0, B.cats[x] || 0));
  const opc = sel => meses.map(m => `<option value="${m}"${m === sel ? ' selected' : ''}>${cap(nomeMesLongo(m))}${m === MES_ATUAL ? ' (este mês)' : ''}</option>`).join('');
  const dif = (x, y, bomSeMenor) => { const d = x - y; if (Math.abs(d) < 0.5) return '<span class="fraco">igual</span>'; const ruim = bomSeMenor ? d > 0 : d < 0; return `<span class="${ruim ? 'delta-mais' : 'delta-menos'}">${d > 0 ? '+' : '-'}${fmt0(Math.abs(d))}</span>`; };
  const col = (m, R, O) => `<div class="cmp-col"><h3>${cap(nomeMesLongo(m))}${ateDia ? ` <small>até dia ${DIA_HOJE}</small>` : ''}</h3><dl><dt>Entrou</dt><dd class="pos">${fmt0(R.ent)}</dd><dt>Saiu</dt><dd class="gasto">${fmt0(R.sai)}</dd><dt>Saldo</dt><dd class="${R.saldo < 0 ? 'neg' : 'pos'}">${R.saldo < 0 ? '-' : ''}${fmt0(Math.abs(R.saldo))}</dd></dl></div>`;
  const bomSeMenor = lado === 'gasto';
  const maiores = ks.slice().sort((x, y) => Math.abs((A.cats[y] || 0) - (B.cats[y] || 0)) - Math.abs((A.cats[x] || 0) - (B.cats[x] || 0))).slice(0, 5);
  el.innerHTML = `<header><div><span class="sobretitulo">Comparar meses</span><h2>${cap(nomeMes(a))} x ${nomeMes(b)}${ateDia ? `, até o dia ${DIA_HOJE}` : ''}</h2></div>
    <span class="vista"><button data-cd="" aria-pressed="${ateDia}">Até o mesmo dia</button><button data-cd="mes" aria-pressed="${!ateDia}">Mês inteiro</button></span></header>
    <div class="cmp-escolha"><select id="cmp-a" class="campo" aria-label="Mês">${opc(a)}</select><span class="cmp-x">comparado com</span><select id="cmp-b" class="campo" aria-label="Comparado com">${opc(b)}</select></div>
    <div class="cmp-lados">${col(a, A)}${col(b, B)}</div>
    <h3 class="cmp-sub">Maiores diferenças em ${lado === 'gasto' ? 'gastos' : 'ganhos'}</h3>${tabCmp(maiores)}
    <details class="dobra"><summary>Todas as ${ks.length} categorias</summary>${tabCmp(ks, true)}</details>`;
  function tabCmp(lista, comTotal) { return `<div class="rolagem sem-borda"><table class="tabela cmp-tab"><thead><tr><th>Categoria</th><th class="v">${nomeMes(a)}</th><th class="v">${nomeMes(b)}</th><th class="v">Diferença</th></tr></thead><tbody>${lista.map(k => `<tr><td><span class="nome-ico">${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</span></td><td class="v">${fmt0(A.cats[k] || 0)}</td><td class="v fraco">${fmt0(B.cats[k] || 0)}</td><td class="v">${dif(A.cats[k] || 0, B.cats[k] || 0, bomSeMenor)}</td></tr>`).join('')}</tbody>
    ${comTotal ? `<tfoot><tr><td>Total</td><td class="v">${fmt0(lado === 'gasto' ? A.sai : A.ent)}</td><td class="v">${fmt0(lado === 'gasto' ? B.sai : B.ent)}</td><td class="v">${dif(lado === 'gasto' ? A.sai : A.ent, lado === 'gasto' ? B.sai : B.ent, bomSeMenor)}</td></tr></tfoot>` : ''}</table></div>`; }
  $('#cmp-a', el).onchange = e => mudaSel({ ca: e.target.value === MES_ATUAL ? '' : e.target.value });
  $('#cmp-b', el).onchange = e => mudaSel({ cb: e.target.value });
  $$('[data-cd]', el).forEach(bt => bt.onclick = () => mudaSel({ cd: bt.dataset.cd }));
}

/* Categorias */
function telaCategorias(el) {
  const f = E.f, jan = janela();
  const lado = ladoAtual();
  const lista = U.filter(l => passa(l) && (lado === 'gasto' ? l.tipo === 'despesa' : l.tipo === 'receita') && jan.meses.includes(mesDe(l)));
  const sinal = lado === 'gasto' ? -1 : 1;
  // "Este mes": compara o mes atual com o que os 6 meses anteriores tinham ate o mesmo dia.
  const esteMes = f.per === '1';
  const comp = esteMes ? faixa(somaMes(MES_ATUAL, -5), somaMes(MES_ATUAL, -1)).filter(m => m >= PRIMEIRO_MES) : (jan.completos.length ? jan.completos : jan.meses);
  const ultimo = esteMes ? MES_ATUAL : comp[comp.length - 1];
  const cats = {};
  const ponha = (k) => (cats[k] = cats[k] || { total: 0, porMes: {}, ateDia: {} });
  for (const l of lista) {
    const k = l.catK, m = mesDe(l), v = sinal * valorDe(l);
    ponha(k); cats[k].total += v; cats[k].porMes[m] = (cats[k].porMes[m] || 0) + v;
  }
  if (esteMes) for (const l of U) {
    if (!passa(l) || (lado === 'gasto' ? l.tipo !== 'despesa' : l.tipo !== 'receita')) continue;
    const m = mesDe(l); if (!comp.includes(m) || !cats[l.catK]) continue;
    const v = sinal * valorDe(l);
    cats[l.catK].porMes[m] = (cats[l.catK].porMes[m] || 0) + v;
    if (+l.data.slice(8, 10) <= DIA_HOJE) cats[l.catK].ateDia[m] = (cats[l.catK].ateDia[m] || 0) + v;
  }
  const total = soma(Object.values(cats), c => c.total);
  const ord = Object.entries(cats).sort((a, b) => b[1].total - a[1].total);
  const maxT = ord.length ? ord[0][1].total : 1;
  const vis = E.s.vis || 'ranking';
  const sel = E.s.c;

  el.innerHTML = `
  <section class="cartao"><header><div><span class="sobretitulo">${jan.meses.length === 1 ? nomeMesLongo(jan.meses[0]) : nomeMes(jan.meses[0]) + ' a ' + nomeMes(jan.meses[jan.meses.length - 1])}</span>
    <h2>${lado === 'gasto' ? 'Gastos' : 'Ganhos'} por categoria: ${fmt0(total)}</h2>
    <p>${esteMes ? `Comparação: ${nomeMes(MES_ATUAL)} até o dia ${DIA_HOJE} contra o que os ${comp.length} meses anteriores tinham até o mesmo dia.` : `Média calculada sobre ${comp.length} ${comp.length === 1 ? 'mês completo' : 'meses completos'}. Comparação: ${nomeMes(ultimo)} contra essa média.`}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <span class="vista"><button data-lado="gasto" aria-pressed="${lado === 'gasto'}">Gastos</button><button data-lado="ganho" aria-pressed="${lado === 'ganho'}">Ganhos</button></span>
      <span class="vista"><button data-vis="ranking" aria-pressed="${vis === 'ranking'}">Ranking</button><button data-vis="evolucao" aria-pressed="${vis === 'evolucao'}">Evolução</button><button data-vis="tabela" aria-pressed="${vis === 'tabela'}">Tabela</button></span>
    </div></header>
    <div id="cat-corpo"></div>
  </section>
  <div id="cat-detalhe"></div>`;
  $$('[data-lado]', el).forEach(b => b.onclick = () => irPara(E.tela, { mov: E.f.mov === 'tudo' ? 'tudo' : b.dataset.lado }, { lado: b.dataset.lado === 'ganho' ? 'ganho' : '', c: '', m: '' }, true));
  $$('[data-vis]', el).forEach(b => b.onclick = () => mudaSel({ vis: b.dataset.vis }));

  const corpo = $('#cat-corpo');
  const mediaDe = c => comp.length ? soma(comp, m => c.porMes[m] || 0) / comp.length : 0;
  const mediaComparada = c => esteMes ? (comp.length ? soma(comp, m => c.ateDia[m] || 0) / comp.length : 0) : mediaDe(c);
  if (!ord.length) corpo.innerHTML = '<div class="vazio">Nada com esses filtros.</div>';
  else if (vis === 'ranking') {
    corpo.innerHTML = `<div class="ranking ${lado}"><div class="linha-cat cab"><span class="nome">Categoria</span><span class="barra"></span><span class="valor">${esteMes ? 'Até hoje' : 'Total'}</span><span class="delta">${esteMes ? 'x média até dia ' + DIA_HOJE : nomeMes(ultimo) + ' x média'}</span></div>${ord.map(([k, c]) => {
      const md = mediaComparada(c), u = c.porMes[ultimo] || 0, d = md ? u / md - 1 : null;
      const ruim = lado === 'gasto' ? d > 0.1 : d < -0.1;
      const bom = lado === 'gasto' ? d < -0.1 : d > 0.1;
      const delta = d == null ? '' : u === 0 ? `<span class="fraco">sem ${lado === 'gasto' ? 'gasto' : 'entrada'}</span>` : pct(d);
      return `<div class="linha-cat${sel === k ? ' sel' : ''}" data-k="${esc(k)}"><span class="nome">${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</span>
        <span class="barra"><b style="width:${c.total / maxT * 100}%"></b></span>
        <span class="valor">${fmt0(c.total)} <span class="fraco" style="font-weight:500">${Math.round(c.total / total * 100)}%</span></span>
        <span class="delta ${d == null || u === 0 ? '' : ruim ? 'acima' : bom ? 'abaixo' : 'fraco'}" title="${nomeMes(ultimo)}: ${fmt0(u)} · média: ${fmt0(md)}">${delta}</span></div>`;
    }).join('')}</div><p class="nota">Barra e valor: total no período e a parte que a categoria tem do total. Última coluna: ${esteMes ? 'o mês atual comparado com o que você costuma gastar até o mesmo dia' : 'o último mês completo comparado com a média mensal da categoria'} (vermelho quando passa em mais de 10%).</p>`;
  } else if (vis === 'evolucao') {
    const topo = ord.slice(0, 12);
    corpo.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px">${topo.map(([k, c]) => {
      const vals = jan.meses.map(m => c.porMes[m] || 0), md = mediaDe(c);
      return `<button class="pessoa${sel === k ? ' sel' : ''}" data-k="${esc(k)}" style="gap:6px"><div style="display:flex;justify-content:space-between;width:100%;gap:8px"><strong class="nome-ico">${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</strong><span class="fraco pequeno">média ${fmt0(md)}</span></div>${mini(vals, jan.meses, md, lado)}</button>`;
    }).join('')}</div><p class="nota">Cada quadro tem a sua própria escala, para mostrar a tendência da categoria. Linha tracejada: média mensal. Barra mais clara: mês atual, ainda incompleto.</p>`;
  } else {
    corpo.innerHTML = `<div class="rolagem"><table class="tabela"><thead><tr><th>Categoria</th>${jan.meses.map(m => `<th class="v">${nomeMes(m)}</th>`).join('')}<th class="v">Média</th><th class="v">Total</th></tr></thead><tbody>
      ${ord.map(([k, c]) => `<tr class="clicavel${sel === k ? ' sel' : ''}" data-k="${esc(k)}"><td class="nome-ico">${icoCat(nomeCatK(k))}${esc(nomeCatK(k))}</td>${jan.meses.map(m => `<td class="v">${c.porMes[m] ? fmt0(c.porMes[m]) : '<span class="fraco">0</span>'}</td>`).join('')}<td class="v">${fmt0(mediaDe(c))}</td><td class="v"><b>${fmt0(c.total)}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  $$('[data-k]', corpo).forEach(e => e.onclick = () => mudaSel({ c: e.dataset.k === sel ? '' : e.dataset.k, m: '' }));

  // Detalhe da categoria (drill-down) ou, sem categoria, o mes escolhido
  const det = $('#cat-detalhe');
  if (!sel && !E.s.m) return;
  const lc = lista.filter(l => (!sel || l.catK === sel));
  const doMes = E.s.m ? lc.filter(l => mesDe(l) === E.s.m) : lc;
  const c = sel ? cats[sel] : null;
  const md = c ? mediaDe(c) : 0;
  det.innerHTML = `<section class="cartao"><header><div>
    <div class="migalha"><button data-ir="todas">Categorias</button>${sel ? ` › <button data-ir="cat">${esc(nomeCatK(sel))}</button>` : ''}${E.s.m ? ` › <strong>${nomeMesLongo(E.s.m)}</strong>` : ''}</div>
    <h2 style="margin-top:6px" class="nome-ico">${sel ? icoCat(nomeCatK(sel)) + esc(nomeCatK(sel)) : 'Todas as categorias'}${E.s.m ? ' em ' + nomeMesLongo(E.s.m) : ''}: ${fmt0(soma(doMes, l => sinal * valorDe(l)))}</h2>
    ${c ? `<p>Média mensal ${fmt0(md)}. Clique numa barra para ver só aquele mês.</p>` : ''}</div>
    ${sel ? `<button class="botao" id="filtra-cat">Usar como filtro em todas as telas</button>` : ''}</header>
    ${c ? '<div id="g-cat"></div>' : ''}
    <h3 style="font-size:14px;margin:18px 0 10px">Lançamentos${E.s.m ? ' de ' + nomeMesLongo(E.s.m) : ' do período'}</h3>
    ${tabelaLanc(doMes.sort((a, b) => b.data.localeCompare(a.data)), { altura: 420 })}</section>`;
  if (c) grafico($('#g-cat'), {
    titulo: 'Evolução da categoria', meses: jan.meses, sel: E.s.m, altura: 220,
    series: [{ id: 'v', label: nomeCatK(sel), cor: lado === 'gasto' ? COR.gasto : COR.ganho, val: m => c.porMes[m] || 0, hachura: m => m > MES_ATUAL }],
    linhas: [{ label: 'Média mensal', cor: COR.media, val: () => md, reta: true, tracejada: true, rotulo: 'média ' + curto(md) }], rotuloLinhas: true,
    rotulos: (m, i) => { const vs = jan.meses.map(x => c.porMes[x] || 0); const mx = Math.max(...vs); return (i === vs.length - 1 || vs[i] === mx) && vs[i] > 0 ? curto(vs[i]) : null; },
    dica: m => `<b>${nomeMesLongo(m)}</b>${linhaDica(lado === 'gasto' ? COR.gasto : COR.ganho, nomeCatK(sel), c.porMes[m] || 0)}<div class="rod">${linhaDica(null, 'Média mensal', md)}${linhaDica(null, 'Lançamentos', 0).replace(fmt(0), String(lc.filter(l => mesDe(l) === m).length))}</div>`,
    aoClicar: m => mudaSel({ m: E.s.m === m ? '' : m }),
  });
  $$('[data-ir]', det).forEach(b => b.onclick = () => b.dataset.ir === 'todas' ? mudaSel({ c: '', m: '' }) : mudaSel({ m: '' }));
  const fc = $('#filtra-cat'); if (fc) fc.onclick = () => irPara('lancamentos', { cat: sel }, {});
  if (!E.s.vis || E.s.vis === 'ranking') det.scrollIntoView({ block: 'nearest' });
}

/* Proximos meses */
function telaProximos(el) {
  const proj = projecao(), renda = rendaMedia();
  const selM = E.s.m && proj.r[E.s.m] ? E.s.m : '';
  // Faturas a partir do mes atual; os meses pagos ficam atras de um botao.
  const verAnt = E.s.ant === '1';
  const iniFat = somaMes(MES_ATUAL, verAnt ? -3 : 0);
  const fatDe = (c, m) => D.faturas.find(x => x.cartao === c && x.vence.slice(0, 7) === m && x.valor > 0);
  const cartoes = [...new Set(D.faturas.map(f => f.cartao))].filter(c => D.faturas.some(f => f.cartao === c && f.vence.slice(0, 7) >= iniFat && f.valor > 0));
  const mesesFat = faixa(iniFat, HORIZONTE).filter(m => cartoes.some(c => fatDe(c, m)));
  const diasAte = d => Math.round((new Date(d + 'T12:00:00') - new Date(HOJE + 'T12:00:00')) / 864e5);
  const totProx = soma(proj.meses.slice(1), m => proj.r[m].total);
  const comDia = E.s.dd !== '0';
  const tot = m => comDia ? proj.r[m].previsao : proj.r[m].total;

  el.innerHTML = `
  <div class="sinais">
    ${proj.meses.slice(0, 4).map((m, i) => `<div class="sinal${i === 1 ? ' destaque' : ''}"><span>${i === 0 ? 'Resto de ' + nomeMesLongo(m).split(' ')[0] : cap(nomeMesLongo(m))}</span><strong>${fmt0(tot(m))}</strong><small>${fmt0(proj.r[m].total)} contratados${comDia ? ' + ' + fmt0(proj.r[m].diaadia) + ' de dia a dia' : ''}. ${i === 0 ? 'Até o fim do mês.' : (renda - tot(m) >= 0 ? 'Sobram ' + fmt0(renda - tot(m)) + ' da renda média.' : 'Passa da renda média em ' + fmt0(tot(m) - renda) + '.')}</small></div>`).join('')}
  </div>
  <section class="cartao"><header><div><span class="sobretitulo">Total comprometido por mês</span><h2>${fmt0(totProx)} já contratados de ${nomeMes(proj.meses[1])} a ${nomeMes(HORIZONTE)}</h2>
    <p>Pelo mês em que o dinheiro sai. Fixos listrados: estimativa, repetindo o último valor de fixos e boletos que ainda não têm lançamento. Cinza listrado: gasto típico do dia a dia (${fmt0(proj.mediaVar)} por mês, mediana), descontado o que já está na fatura. Linha tracejada: sua renda média (${fmt0(renda)}).${E.f.pessoa === 'meu' ? ' Em "Só o meu", compras feitas para terceiros ficam fora; para ver o valor cheio das faturas, escolha "Meu e de terceiros".' : ''}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="pequeno" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="dd"${comDia ? ' checked' : ''}> somar o dia a dia</label><span class="vista"><button data-v="g" aria-pressed="${E.s.vis !== 'tabela'}">Gráfico</button><button data-v="t" aria-pressed="${E.s.vis === 'tabela'}">Tabela</button></span></div></header>
    <div id="g-proj"></div></section>
  <div id="proj-mes"></div>
  <div style="display:grid;gap:20px">
    <section class="cartao"><header><div><span class="sobretitulo">Faturas por cartão</span><h2>Valor e situação de cada fatura</h2><p>Valores das faturas como estão hoje. Clique numa fatura para ver os itens.</p></div>
      <button class="botao" id="ver-ant">${verAnt ? 'Esconder meses pagos' : 'Ver meses pagos'}</button></header>
      <div class="rolagem" style="max-height:none"><table class="tabela matriz"><thead><tr><th>Cartão</th>${mesesFat.map(m => `<th class="v">${nomeMes(m)}</th>`).join('')}</tr></thead><tbody>
      ${cartoes.map(c => `<tr><td><b>${esc(cap(c))}</b></td>${mesesFat.map(m => {
        const f = fatDe(c, m);
        if (!f) return '<td class="cel fraco" style="cursor:default">·</td>';
        const sit = f.situacao === 'paga' || f.saldo < 0.5 ? 'paga' : f.situacao === 'vencida' ? 'vencida' : 'aberta';
        const k = f.cartao + ' ' + f.vence;
        const venc = f.vence_real || f.vence, dias = diasAte(venc);
        const parcial = sit !== 'paga' && f.pago > 0.5;
        const quando = dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : dias > 1 && dias <= 7 ? `vence em ${dias} dias` : 'vence ' + dataBR(venc).slice(0, 5);
        const perto = sit !== 'paga' && dias >= 0 && dias <= 7;
        const nota = sit === 'paga' ? 'paga' : sit === 'vencida' ? 'resta ' + fmt0(f.saldo) : (parcial ? 'falta ' + fmt0(f.saldo) + ', ' : '') + quando;
        return `<td class="cel ${sit}${perto ? ' perto' : ''}${E.s.fat === k ? ' sel' : ''}" data-fat="${esc(k)}">${fmt0(f.valor)}<small>${nota}</small></td>`;
      }).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td>${mesesFat.map(m => { const fs = cartoes.map(c => fatDe(c, m)).filter(Boolean); const falta = soma(fs, f => f.situacao === 'paga' ? 0 : Math.max(0, f.saldo)); return `<td class="v">${fmt0(soma(fs, f => f.valor))}${falta > 0.5 && falta < soma(fs, f => f.valor) - 0.5 ? `<small>falta ${fmt0(falta)}</small>` : ''}</td>`; }).join('')}</tr></tfoot></table></div>
      <div id="fat-itens"></div></section>
    <section class="cartao"><header><div><span class="sobretitulo">Compras parceladas</span><h2 id="tit-parcelas">Parcelas que ainda vão cair</h2><p>Agrupadas por compra, com o que ainda falta pagar de cada uma.</p></div></header>
      <div id="parcelas"></div></section>
  </div>
  <div id="atrasos"></div>`;

  $$('[data-v]', el).forEach(b => b.onclick = () => mudaSel({ vis: b.dataset.v === 't' ? 'tabela' : '' }));
  $('#dd').onchange = e => mudaSel({ dd: e.target.checked ? '' : '0' });
  const gp = $('#g-proj');
  if (E.s.vis === 'tabela') {
    gp.innerHTML = `<div class="rolagem sem-borda"><table class="tabela"><thead><tr><th>Mês</th>${TIPOS_PROJ.map(t => `<th class="v det">${t.label}</th>`).join('')}<th class="v">Contratado</th><th class="v det">Dia a dia</th><th class="v">Previsão</th><th class="v det">A receber de terceiros</th><th class="v">Sobra da renda média</th></tr></thead><tbody>
      ${proj.meses.map(m => `<tr class="clicavel${selM === m ? ' sel' : ''}" data-ym="${m}"><td>${nomeMes(m)}</td>${TIPOS_PROJ.map(t => `<td class="v det">${fmt0(proj.r[m][t.id])}</td>`).join('')}<td class="v">${fmt0(proj.r[m].total)}</td><td class="v fraco det">${comDia ? fmt0(proj.r[m].diaadia) : ''}</td><td class="v"><b>${fmt0(tot(m))}</b></td><td class="v pos det">${proj.aReceber[m] ? fmt0(proj.aReceber[m]) : ''}</td><td class="v ${renda - tot(m) >= 0 ? 'pos' : 'devo'}">${fmt0(renda - tot(m))}</td></tr>`).join('')}</tbody></table></div>`;
    $$('tr[data-ym]', gp).forEach(t => t.onclick = () => mudaSel({ m: t.dataset.ym === selM ? '' : t.dataset.ym }));
  } else {
    const temEst = m => { const fx = proj.r[m].itens.filter(l => !l.cartao && l.fixo); return soma(fx.filter(l => l.estimado), l => -l.valor) > soma(fx, l => -l.valor) / 2; };
    grafico(gp, {
      titulo: 'Comprometido por mês', meses: proj.meses, sel: selM, empilhar: true, rotuloTotal: true, altura: 290,
      series: TIPOS_PROJ.map(t => ({ id: t.id, label: t.label, cor: t.cor, val: m => proj.r[m][t.id], hachura: t.id === 'fixos' ? temEst : null })).concat(comDia ? [{ id: 'dia', label: 'Dia a dia (média)', cor: COR_DIA, val: m => proj.r[m].diaadia, hachura: () => true }] : []),
      linhas: [{ label: 'Renda média', cor: COR.ganho, val: () => renda, reta: true, tracejada: true, rotulo: 'renda ' + curto(renda) }], rotuloLinhas: true,
      dica: m => `<b>${nomeMesLongo(m)}</b>${TIPOS_PROJ.map(t => linhaDica(t.cor, t.label, proj.r[m][t.id])).join('')}${comDia ? linhaDica(COR_DIA, 'Dia a dia (média)', proj.r[m].diaadia) : ''}<div class="rod">${linhaDica(null, 'Contratado', proj.r[m].total)}${linhaDica(null, 'Previsão', tot(m))}${linhaDica(null, 'Sobra sobre a renda média', renda - tot(m))}${proj.aReceber[m] ? linhaDica(null, 'A receber de terceiros', proj.aReceber[m]) : ''}</div>`,
      aoClicar: m => mudaSel({ m: m === selM ? '' : m }),
    });
  }

  if (selM) {
    const its = proj.r[selM].itens.slice().sort((a, b) => a.data.localeCompare(b.data));
    $('#proj-mes').innerHTML = `<section class="cartao"><header><div><div class="migalha"><button id="tira-m">Próximos meses</button> › <strong>${nomeMesLongo(selM)}</strong></div>
      <h2 style="margin-top:6px">${fmt0(proj.r[selM].total)} que vão sair em ${nomeMesLongo(selM)}</h2></div></header>
      <div class="grade-2 igual">${TIPOS_PROJ.map(t => {
        const g = its.filter(t.de); if (!g.length) return '';
        return `<div><h3 style="font-size:13px;margin:0 0 8px"><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${t.cor};margin-right:6px"></i>${t.label}: ${fmt0(soma(g, l => -valorDe(l) * fatorFat(l)))}</h3>${g.some(l => fatorFat(l) < 1) ? '<p class="nota" style="margin:0 0 8px">Inclui fatura já paga em parte: conta só o que falta pagar.</p>' : ''}${tabelaLanc(g, { altura: 300 })}</div>`;
      }).join('')}</div></section>`;
    $('#tira-m').onclick = () => mudaSel({ m: '' });
  }

  $$('[data-fat]', el).forEach(td => td.onclick = () => mudaSel({ fat: td.dataset.fat === E.s.fat ? '' : td.dataset.fat }));
  $('#ver-ant').onclick = () => mudaSel({ ant: verAnt ? '' : '1' });
  if (E.s.fat) {
    const f = FAT.get(E.s.fat);
    const its = U.filter(l => l.fatura === E.s.fat).sort((a, b) => a.data.localeCompare(b.data));
    const somaItens = soma(its, l => -l.valor);
    $('#fat-itens').innerHTML = f ? `<h3 style="font-size:14px;margin:18px 0 6px">Fatura ${esc(cap(f.cartao))} de ${nomeMesLongo(f.vence.slice(0, 7))}</h3>
      <p class="nota" style="margin:0 0 10px">Ciclo de ${dataBR(f.inicio)} a ${dataBR(f.fim)}, vence ${dataBR(f.vence_real || f.vence)}. Fatura: ${fmt(f.valor)}, já pago ${fmt(f.pago)}. ${Math.abs(somaItens - f.valor) > 0.5 ? `<strong>Os itens somam ${fmt(somaItens)}: diferença de ${fmt(somaItens - f.valor)}.</strong>` : 'Os itens batem com a fatura.'}</p>
      ${tabelaLanc(its, { altura: 320, valorBruto: true })}` : '';
  }

  // Parcelas ativas
  const grupos = new Map();
  for (const l of U) {
    if (!l.parcela || l.tipo !== 'despesa' || !passa(l, E.f, { ignorarSit: true })) continue;
    const [, tot] = l.parcela.split('/');
    const base = l.desc.replace(/\s*[-(]?\s*parcela\s*\d+\s*\/\s*\d+\)?/i, '').trim();
    const k = l.conta + '|' + base + '|' + tot + '|' + Math.round(Math.abs(l.valor));
    if (!grupos.has(k)) grupos.set(k, { base, conta: l.conta, tot: +tot, itens: [], pessoa: l.pessoa });
    grupos.get(k).itens.push(l);
  }
  const ativas = [...grupos.values()].map(g => {
    const fut = g.itens.filter(l => l.mesPag > MES_ATUAL || (l.mesPag === MES_ATUAL && !l.faturaPaga));
    const fim = g.itens.reduce((m, l) => l.mesPag > m ? l.mesPag : m, '');
    return { ...g, fut, fim, restante: soma(fut, l => -valorDe(l)), valorParc: -valorDe(g.itens[0]) };
  }).filter(g => g.fut.length && g.restante > 0.005).sort((a, b) => b.fim.localeCompare(a.fim) || b.restante - a.restante);
  $('#tit-parcelas').textContent = ativas.length ? `Parcelas que ainda vão cair: ${fmt0(soma(ativas, g => g.restante))} em ${ativas.length} ${ativas.length === 1 ? 'compra' : 'compras'}` : 'Parcelas que ainda vão cair';
  $('#parcelas').innerHTML = ativas.length ? `<table class="tabela"><thead><tr><th>Compra</th><th class="v det">Parcela</th><th class="v det">Faltam</th><th class="v">Restante</th><th class="v det">Última</th></tr></thead><tbody>
    ${ativas.map(g => `<tr><td>${esc(g.base)}<span class="so-cel">${fmt(g.valorParc)} x ${g.fut.length} até ${nomeMes(g.fim)}</span><span class="selo">${esc(g.conta)}</span>${g.pessoa ? `<span class="selo tagp">${g.pessoa === '?' ? 'terceiro' : esc(g.pessoa)}</span>` : ''}</td><td class="v det">${fmt(g.valorParc)}<br><span class="fraco pequeno">${g.tot}x</span></td><td class="v det">${g.fut.length}</td><td class="v"><b>${fmt0(g.restante)}</b></td><td class="v det">${nomeMes(g.fim)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>${ativas.length} compras com parcelas pela frente</td><td class="det"></td><td class="det"></td><td class="v">${fmt0(soma(ativas, g => g.restante))}</td><td class="det"></td></tr></tfoot></table>` : '<div class="vazio">Nenhuma parcela pela frente com esses filtros.</div>';

  const atr = U.filter(l => l.tipo === 'despesa' && !l.cartao && !l.pago && !l.sintetico && l.mes < MES_ATUAL);
  if (atr.length) $('#atrasos').innerHTML = `<section class="cartao"><header><div><span class="sobretitulo">Conferir</span><h2>Contas de meses passados ainda marcadas como não pagas</h2><p>Ficam fora da projeção. Confira se já foram pagas; se foram, peça na conversa para marcar.</p></div></header>${tabelaLanc(atr, { altura: 260 })}</section>`;
}

/* Terceiros */
// Pessoas que acertam todo mes: nao entram no saldo de quem deve. Ex.: new Set(['Irmao'])
const ACERTO_MENSAL = new Set();
// Acertos fechados: tudo comprado ate a data (parcelas futuras dessas compras inclusive) ja esta resolvido;
// fica so o valor combinado, mais o que vier de compra nova depois. Ex.: { 'Irmao': { ate: '2030-01-31', resta: 100 } }
const QUITADO = {};
const quitadoAntes = (l, ate) => { if (l.data <= ate) return true; if (!l.parcela) return false; const n = parseInt(l.parcela, 10) || 1; return somaMes(l.mes, -(n - 1)) <= ate.slice(0, 7); };
// Presente e a sua parte de uma compra dividida sao gasto seu, nao divida da pessoa.
const naoDeve = l => l.tipo === 'despesa' && /presente|doac|\/ meu/.test(semAcento(l.catK || ''));
function telaTerceiros(el) {
  const movs = U.filter(l => l.pessoa && ehMov(l) && (!E.f.conta || l.conta === E.f.conta));
  // Sem pessoa definida nao aparece: so pareceria divida pendente.
  const nomes = [...new Set(movs.map(l => l.pessoa))].filter(p => p !== '?').sort((a, b) => a.localeCompare(b));
  const resumo = p => {
    const todos = movs.filter(l => l.pessoa === p), q = QUITADO[p];
    const ls = q ? todos.filter(l => !quitadoAntes(l, q.ate)) : todos;
    const comprado = soma(ls.filter(l => l.tipo === 'despesa' && !naoDeve(l)), l => -l.valor * l.frac);
    const futuro = soma(ls.filter(l => l.tipo === 'despesa' && l.previsto && !naoDeve(l)), l => -l.valor * l.frac);
    const noMes = ls.filter(l => l.mes === MES_ATUAL && !naoDeve(l));
    const usouMes = soma(noMes.filter(l => l.tipo === 'despesa'), l => -l.valor * l.frac), pagouMes = soma(noMes.filter(l => l.tipo === 'receita' && !l.previsto), l => l.valor * l.frac);
    const devolvido = soma(ls.filter(l => l.tipo === 'receita' && !l.previsto), l => l.valor * l.frac);
    const aReceber = soma(ls.filter(l => l.tipo === 'receita' && l.previsto), l => l.valor * l.frac);
    return { ls: todos, comprado, futuro, devolvido, aReceber, usouMes, pagouMes, q, saldo: (q ? q.resta : 0) + comprado - devolvido };
  };
  const sel = E.s.p || '';
  const iniciais = p => p === '?' ? '?' : p.slice(0, 2).toUpperCase();
  const resumos = new Map(nomes.map(p => [p, resumo(p)]));
  const nomeados = nomes.filter(p => p !== '?' && !ACERTO_MENSAL.has(p));
  const aReceberTot = soma(nomeados, p => Math.max(0, resumos.get(p).saldo));
  const creditoTot = soma(nomeados, p => Math.max(0, -resumos.get(p).saldo));
  const quem = p => nomeados.filter(x => p(resumos.get(x).saldo)).join(', ');
  el.innerHTML = `
  <div class="sinais">
    <div class="sinal"><span>Os outros devem a você</span><strong class="pos">${fmt0(aReceberTot)}</strong><small>${esc(quem(s => s > 0.005)) || 'Ninguém'}</small></div>
    <div class="sinal"><span>Você deve aos outros</span><strong class="credito">${fmt0(creditoTot)}</strong><small>${esc(quem(s => s < -0.005)) || 'Ninguém'}: dinheiro adiantado ou guardado com você</small></div>
  </div>
  <div class="pessoas">${nomes.map(p => {
    const r = resumos.get(p); const base = Math.max(r.comprado, r.devolvido + r.aReceber, 1);
    const nome = p === '?' ? 'Sem pessoa definida' : esc(p);
    const saldo = ACERTO_MENSAL.has(p) ? `<div class="saldo">Acerta todo mês<small>Em ${nomeMes(MES_ATUAL)}: usou ${fmt0(r.usouMes)} no seu cartão e devolveu ${fmt0(r.pagouMes)}. Fora do saldo de quem deve.</small></div>`
      : p === '?' ? `<div class="saldo">${fmt(Math.abs(r.saldo))}<small>sem dono: marque de quem é</small></div>`
      : r.saldo > 0.005 ? `<div class="saldo pos">${fmt(r.saldo)}<small>${nome} deve a você</small></div>`
      : r.saldo < -0.005 ? `<div class="saldo credito">${fmt(-r.saldo)}<small>você deve a ${nome} (adiantou ou deixou guardado)</small></div>`
      : '<div class="saldo">R$ 0,00<small>quitado</small></div>';
    return `<button class="pessoa${p === '?' ? ' sem-dono' : ''}${sel === p ? ' sel' : ''}" data-p="${esc(p)}"><div class="topo"><span class="avatar">${iniciais(p)}</span><h3>${nome}</h3></div>
      ${saldo}
      <div class="progresso" title="Verde: devolvido. Listrado: a receber combinado"><b style="width:${Math.min(100, r.devolvido / base * 100)}%"></b><i style="width:${Math.min(100, r.aReceber / base * 100)}%"></i></div>
      <dl>${r.q ? `<dt>Acertado em ${dataBR(r.q.ate)}; ficou combinado</dt><dd>${fmt(r.q.resta)}</dd><dt>Comprado depois</dt>` : `<dt>Comprado para ${p === '?' ? 'terceiros' : nome}</dt>`}<dd>${fmt(r.comprado)}</dd>${r.futuro ? `<dt>dos quais parcelas a cair</dt><dd>${fmt(r.futuro)}</dd>` : ''}<dt>Já devolveu</dt><dd class="pos">${fmt(r.devolvido)}</dd>${r.aReceber ? `<dt>A receber combinado</dt><dd>${fmt(r.aReceber)}</dd>` : ''}</dl></button>`;
  }).join('')}</div>
  <div id="pessoa-det"></div>
  <details class="cartao como-funciona"><summary>Como funciona</summary>
    <p>Cada compra para outra pessoa recebe o nome dela. A compra continua na fatura do cartão (a fatura bate com o banco), mas sai do seu gasto. Quando a pessoa devolve, o Pix entra com o mesmo nome e não conta como ganho seu. Os totais são de todo o histórico. Presentes e a sua parte de uma compra dividida não contam como dívida.</p></details>`;
  $$('[data-p]', el).forEach(b => b.onclick = () => mudaSel({ p: b.dataset.p === sel ? '' : b.dataset.p }));
  if (!sel || !nomes.includes(sel)) return;

  const r = resumo(sel);
  const ls = r.ls.slice().sort((a, b) => a.data.localeCompare(b.data));
  let acc = 0;
  const linhas = ls.map(l => { const v = l.tipo === 'despesa' ? -l.valor * l.frac : -l.valor * l.frac; acc += l.previsto && l.tipo === 'receita' ? 0 : v; return { l, v, acc }; });
  const meses = faixa(ls[0].mes, ls[ls.length - 1].mesPag > ls[ls.length - 1].mes ? ls[ls.length - 1].mesPag : ls[ls.length - 1].mes);
  const porM = {}; for (const l of ls) { const m = l.mes; porM[m] = porM[m] || { c: 0, d: 0 }; if (l.tipo === 'despesa') porM[m].c += -l.valor * l.frac; else porM[m].d += l.valor * l.frac; }
  const semPessoa = sel === '?';
  $('#pessoa-det').innerHTML = `<section class="cartao"><header><div><span class="sobretitulo">${semPessoa ? 'Dinheiro de terceiros sem dono' : 'Conta corrente com ' + esc(sel)}</span>
    <h2>${semPessoa ? 'Marque de quem é cada lançamento' : 'Comprado x devolvido por mês'}</h2>
    <p>${semPessoa ? 'Estes lançamentos estão em categorias de terceiros, mas sem nome. Escolha a pessoa para o saldo dela ficar certo: a escolha grava no banco na hora.' : 'Barras listradas: parcelas ou devoluções que ainda vão acontecer.'}</p></div>
    ${semPessoa ? '' : `<button class="botao" id="ver-lanc-p">Ver nos lançamentos</button>`}</header>
    ${semPessoa ? '' : '<div id="g-pessoa"></div>'}
    <div class="rolagem" style="max-height:440px;margin-top:14px"><table class="tabela"><thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th class="v">Comprado</th><th class="v">Devolvido</th>${semPessoa ? '<th>Pessoa</th>' : '<th class="v">Saldo</th>'}</tr></thead><tbody>
    ${linhas.slice().reverse().map(({ l, v, acc }) => `<tr><td class="num fraco">${dataBR(l.data)}</td><td>${esc(l.desc)}<br>${selos(l)}</td><td class="pequeno">${esc(l.conta)}</td>
      <td class="v">${l.tipo === 'despesa' ? fmt(v) : ''}</td><td class="v pos">${l.tipo === 'receita' ? fmt(-v) : ''}</td>
      ${semPessoa ? `<td><select data-tag="${esc(l.id)}" class="busca" style="min-width:120px;padding:5px"><option value="">escolher</option>${PESSOAS.map(p => `<option>${esc(p)}</option>`).join('')}</select></td>` : `<td class="v"><b>${fmt(acc)}</b></td>`}</tr>`).join('')}</tbody></table></div></section>`;
  if (!semPessoa) {
    grafico($('#g-pessoa'), {
      titulo: 'Comprado e devolvido', meses, altura: 220,
      series: [
        { id: 'c', label: 'Comprado para ' + sel, cor: COR.gasto, val: m => (porM[m] || {}).c || 0, hachura: m => m > MES_ATUAL },
        { id: 'd', label: 'Devolvido', cor: COR.ganho, val: m => (porM[m] || {}).d || 0, hachura: m => m > MES_ATUAL },
      ],
      dica: m => `<b>${nomeMesLongo(m)}</b>${linhaDica(COR.gasto, 'Comprado', (porM[m] || {}).c || 0)}${linhaDica(COR.ganho, 'Devolvido', (porM[m] || {}).d || 0)}`,
    });
    $('#ver-lanc-p').onclick = () => irPara('lancamentos', { pessoa: 'p:' + sel, per: 'tudo', sit: 'ambos' }, {});
  }
  $$('[data-tag]').forEach(s => s.onchange = () => {
    if (!s.value) return;
    s.disabled = true;
    salvar('/api/editar', { id: Number(s.dataset.tag), pessoa: s.value }, 'Pessoa gravada no banco').finally(() => { s.disabled = false; });
  });
}

/* Lancamentos */
function telaLancamentos(el) {
  const jan = janela();
  const comInternos = E.s.int === '1';
  const noMes = l => E.s.m ? mesDe(l) === E.s.m : jan.meses.includes(mesDe(l));
  // Mes futuro escolhido: mostra o previsto mesmo com "Realizado" marcado (senao viria vazio).
  const futuro = !!E.s.m && E.s.m > MES_ATUAL;
  let lista = U.filter(l => passaMov(l) && (passa(l, E.f, { ignorarSit: futuro }) || (comInternos && !ehMov(l) && (!E.f.conta || l.conta === E.f.conta) && (!E.f.q || semAcento(l.desc).includes(semAcento(E.f.q))))) && noMes(l));
  // Todos os meses com dados, do mais novo ao mais antigo, para o seletor de mes.
  const mesesTodos = faixa(PRIMEIRO_MES, HORIZONTE).reverse();
  const ord = E.s.ord || '-data';
  const campo = ord.replace('-', ''), dir = ord.startsWith('-') ? -1 : 1;
  const chave = { data: l => l.data, valor: l => valorDe(l), desc: l => semAcento(l.desc), cat: l => semAcento(l.cat) }[campo] || (l => l.data);
  lista.sort((a, b) => { const x = chave(a), y = chave(b); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
  el.innerHTML = `<section class="cartao"><header><div><span class="sobretitulo">${E.s.m ? cap(nomeMesLongo(E.s.m)) : jan.meses.length === 1 ? cap(nomeMesLongo(jan.meses[0])) : nomeMes(jan.meses[0]) + ' a ' + nomeMes(jan.meses[jan.meses.length - 1])}</span><h2>${lista.length} lançamentos</h2>${futuro && E.f.sit === 'real' ? '<p>Mês futuro: mostrando o que está previsto.</p>' : ''}</div>
    <div class="controles-lanc"><input class="busca" id="busca" type="search" placeholder="Buscar nome, valor ou data" value="${esc(E.f.q)}">
    <select id="sel-m" class="campo" aria-label="Mês"><option value="">Todos os meses do período</option>${mesesTodos.map(m => `<option value="${m}"${E.s.m === m ? ' selected' : ''}>${cap(nomeMesLongo(m))}${m === MES_ATUAL ? ' (este mês)' : m > MES_ATUAL ? ' (futuro)' : ''}</option>`).join('')}</select>
    ${E.s.m ? '<button class="botao" id="tira-m">Ver o período todo</button>' : ''}
    <label class="pequeno" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="int"${comInternos ? ' checked' : ''}> mostrar transferências e pagamentos de fatura</label></div></header>
    <div class="pequeno fraco ordenar">Ordenar por: ${[['data', 'data'], ['valor', 'valor'], ['desc', 'descrição'], ['cat', 'categoria']].map(([k, t]) => `<button class="botao" data-ord="${k}" style="padding:3px 9px${campo === k ? ';background:#0e0e0c;color:#fff' : ''}">${t}${campo === k ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button>`).join(' ')}<span class="dica-editar">Toque num lançamento para corrigir.</span></div>
    <div id="tab"></div></section>`;
  const lim = E.s.lim === 'tudo' ? Infinity : Math.max(200, +E.s.lim || 300);
  $('#tab').innerHTML = tabelaLanc(lista, { limite: lim, altura: 700, longa: true }) + (lista.length > lim ? `<div class="mais-linhas"><button class="botao" id="mais">Mostrar mais ${Math.min(300, lista.length - lim)}</button><button class="botao" id="todos">Mostrar todos os ${lista.length}</button></div>` : '');
  const mais = $('#mais'); if (mais) { mais.onclick = () => mudaSel({ lim: String(lim + 300) }); $('#todos').onclick = () => mudaSel({ lim: 'tudo' }); }
  $('#sel-m').onchange = e => mudaSel({ m: e.target.value });
  let t; $('#busca').oninput = e => { clearTimeout(t); t = setTimeout(() => mudaFiltro({ q: e.target.value }), 350); };
  $('#int').onchange = e => mudaSel({ int: e.target.checked ? '1' : '' });
  $$('[data-ord]').forEach(b => b.onclick = () => mudaSel({ ord: (campo === b.dataset.ord && dir < 0 ? '' : '-') + b.dataset.ord }));
  const tm = $('#tira-m'); if (tm) tm.onclick = () => mudaSel({ m: '' });
}

/* ---------- Render ---------- */
function render() {
  lerHash();
  const T = TELAS[E.tela];
  $('#sobretitulo').textContent = T.sobre; $('#titulo').textContent = T.titulo; $('#subtitulo').textContent = T.sub;
  $$('.rail a').forEach(a => a.classList.toggle('ativo', a.dataset.tela === E.tela));
  renderFiltros();
  const el = $('#tela');
  ({ geral: telaGeral, categorias: telaCategorias, proximos: telaProximos, terceiros: telaTerceiros, lancamentos: telaLancamentos })[E.tela](el);
  fecharSel(); enfeitarSelects();
  const busca = $('#busca'); if (busca && document.activeElement !== busca && E.f.q) { busca.focus(); busca.setSelectionRange(busca.value.length, busca.value.length); }
}

/* ---------- Edicao ---------- */
const editavel = l => !l.sintetico && l.tipo !== 'transferência' && /^\d+$/.test(String(l.id));
let emEdicao = null;
function toast(msg, erro = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('erro', erro); t.classList.add('visivel');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('visivel'), 3200);
}
function atualizarRodape() {
  const dt = new Date(D.geradoEm);
  const quando = dataBR(dt.toLocaleDateString('sv-SE')) + ' ' + dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('#aviso-dados').textContent = window.DADOS_OFFLINE ? 'Sem internet: cópia de ' + quando : 'Atualizado em ' + quando;
  $('#aviso-dados').classList.toggle('offline', !!window.DADOS_OFFLINE);
  $('#rodape').innerHTML = `Dados de <strong>${esc(quando)}</strong> (${D.lancamentos.length} lançamentos). Toque num lançamento para corrigir.`;
}
async function salvar(rota, corpo, ok) {
  if (window.DADOS_OFFLINE) { toast('Sem internet: a edição precisa do servidor.', true); throw new Error('offline'); }
  let r;
  try { r = await fetch(rota, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fin': '1' }, body: JSON.stringify(corpo) }); }
  catch { toast('Sem conexão com o servidor.', true); throw new Error('rede'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.reload(); throw new Error('sessao'); }
  if (!r.ok) { toast(j.erro || 'Não deu para gravar.', true); throw new Error(j.erro || 'erro'); }
  D = window.DADOS = j.dados;
  // Volta a lista para o mesmo ponto depois de redesenhar.
  const y = scrollY, rolagens = $$('#tela .rolagem').map(r => r.scrollTop);
  construir(); render(); atualizarRodape();
  $$('#tela .rolagem').forEach((r, i) => { if (rolagens[i]) r.scrollTop = rolagens[i]; });
  scrollTo(0, y);
  toast(ok);
  return j;
}
function categoriaIdDe(l) {
  const nome = semAcento(l.cat).trim();
  const cands = (D.categorias || []).filter(c => semAcento(c.nome).trim() === nome);
  const tipo = l.valor < 0 ? 'despesa' : 'receita';
  return (cands.find(c => c.tipo === tipo) || cands[0] || {}).id;
}
function pessoaDoBanco(l) {
  const orig = D.lancamentos.find(x => String(x.id) === l.id);
  return (orig && orig.pessoas && orig.pessoas[0]) || '';
}
function abrirEdicao(id) {
  const l = U.find(x => x.id === String(id) && !x.sintetico);
  if (!l || !editavel(l)) return;
  const dlg = $('#dialogo-editar');
  const catId = categoriaIdDe(l);
  const pessoa = pessoaDoBanco(l);
  emEdicao = { l, catId, pessoa };
  $('#ed-onde').textContent = l.conta + (l.parcela ? ' · parcela ' + l.parcela : '') + (l.cartao && l.fatura ? ' · fatura de ' + nomeMes(l.mesPag) : '');
  $('#ed-desc').value = l.desc;
  $('#ed-valor').value = Math.abs(l.valor).toFixed(2);
  $('#ed-tipo').value = l.valor < 0 ? '-1' : '1';
  $('#ed-data').value = l.data;
  const cats = D.categorias || [];
  $('#ed-cat').innerHTML = (catId === undefined ? `<option value="">${esc(l.cat)} (sem correspondência)</option>` : '') +
    ['despesa', 'receita'].map(t => `<optgroup label="${t === 'despesa' ? 'Gastos' : 'Entradas'}">${cats.filter(c => c.tipo === t).map(c => `<option value="${esc(c.id)}"${c.id === catId ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>`).join('');
  const pessoas = [...new Set([...(D.pessoas || []), ...PESSOAS].filter(p => p && p !== '?'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  $('#ed-pessoa').innerHTML = `<option value="">Meu (ninguém)</option>${pessoas.map(p => `<option${p === pessoa ? ' selected' : ''}>${esc(p)}</option>`).join('')}<option value="__nova">Outra pessoa…</option>`;
  $('#ed-pessoa-nova').hidden = true; $('#ed-pessoa-nova').value = '';
  $('#ed-erro').textContent = '';
  $('#ed-apagar').textContent = 'Apagar'; $('#ed-apagar').dataset.confirmar = '';
  dlg.showModal();
  // Sem foco num campo de texto: no celular o teclado abriria cobrindo metade do formulario.
  $('#ed-titulo').focus();
}
function fecharEdicao() { $('#dialogo-editar').close(); emEdicao = null; }
function ligarEdicao() {
  document.addEventListener('click', e => {
    const tr = e.target.closest('tr[data-id], .editavel[data-id]');
    if (tr && !e.target.closest('select,button,a,input')) abrirEdicao(tr.dataset.id);
  });
  document.addEventListener('keydown', e => {
    const tr = e.target.closest && e.target.closest('tr[data-id], .editavel[data-id]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirEdicao(tr.dataset.id); }
  });
  $('#ed-pessoa').onchange = e => { const nova = e.target.value === '__nova'; $('#ed-pessoa-nova').hidden = !nova; if (nova) $('#ed-pessoa-nova').focus(); };
  $('#ed-cancelar').onclick = fecharEdicao;
  $('#form-editar').addEventListener('submit', async e => {
    e.preventDefault();
    if (!emEdicao) return;
    const { l, catId, pessoa } = emEdicao;
    const corpo = { id: Number(l.id) };
    const desc = $('#ed-desc').value.trim();
    const valor = Math.round(Number($('#ed-valor').value) * 100) / 100 * Number($('#ed-tipo').value);
    if (!desc) { $('#ed-erro').textContent = 'A descrição não pode ficar vazia.'; return; }
    if (!(Math.abs(valor) > 0)) { $('#ed-erro').textContent = 'Valor inválido.'; return; }
    if (desc !== l.desc) corpo.descricao = desc;
    if (Math.abs(valor - l.valor) > 0.001) corpo.valor = valor;
    if ($('#ed-data').value && $('#ed-data').value !== l.data) corpo.data = $('#ed-data').value;
    const cat = $('#ed-cat').value;
    if (cat && Number(cat) !== catId) corpo.categoria_id = Number(cat);
    let p = $('#ed-pessoa').value;
    if (p === '__nova') { p = $('#ed-pessoa-nova').value.trim(); if (!p) { $('#ed-erro').textContent = 'Escreva o nome da pessoa.'; return; } }
    if (p !== pessoa) corpo.pessoa = p || null;
    if (Object.keys(corpo).length === 1) { fecharEdicao(); return; }
    $('#ed-salvar').disabled = true; $('#ed-salvar').textContent = 'Salvando…';
    try { await salvar('/api/editar', corpo, 'Lançamento atualizado no banco'); fecharEdicao(); }
    catch (err) { $('#ed-erro').textContent = 'Não gravou: ' + err.message; }
    finally { $('#ed-salvar').disabled = false; $('#ed-salvar').textContent = 'Salvar'; }
  });
  $('#ed-apagar').onclick = async () => {
    const b = $('#ed-apagar');
    if (!emEdicao) return;
    if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = 'Confirmar: apagar de vez'; return; }
    b.disabled = true;
    try { await salvar('/api/apagar', { id: Number(emEdicao.l.id) }, 'Lançamento apagado (o histórico guarda o que era)'); fecharEdicao(); }
    catch (err) { $('#ed-erro').textContent = 'Não apagou: ' + err.message; }
    finally { b.disabled = false; }
  };
  const sair = $('#sair');
  sair.hidden = false;
  sair.onclick = async () => {
    try { await fetch('/api/sair', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fin': '1' }, body: '{}' }); } catch {}
    if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage('sair');
    location.reload();
  };
}


/* ---------- Listas de selecao com visual proprio ----------
   O <select> continua no DOM (fonte da verdade e do evento change); por cima vai um botao
   e uma lista desenhada pela pagina, com grupos, marca do item escolhido e busca nas listas longas. */
const SETA = '<svg class="sel-seta" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const MARCA = '<svg class="sel-marca" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
let selAberto = null;
function fecharSel() {
  if (!selAberto) return;
  selAberto.menu.remove(); selAberto.botao.setAttribute('aria-expanded', 'false'); selAberto.botao.classList.remove('aberto');
  selAberto = null;
}
function enfeitarSelects(raiz = document) {
  for (const sel of raiz.querySelectorAll('.filtros select, select.campo')) {
    if (sel.closest('.sel-bonito')) continue;
    const caixa = document.createElement('span');
    caixa.className = 'sel-bonito' + (sel.classList.contains('princ') ? ' princ' : '') + (sel.id === 'sel-m' ? ' mes' : '');
    const botao = document.createElement('button');
    botao.type = 'button'; botao.className = 'sel-botao';
    botao.setAttribute('aria-haspopup', 'listbox'); botao.setAttribute('aria-expanded', 'false');
    const rotulo = sel.getAttribute('aria-label'); if (rotulo) botao.setAttribute('aria-label', rotulo);
    const texto = () => { const o = sel.options[sel.selectedIndex]; botao.innerHTML = '<span class="sel-texto">' + esc(o ? o.textContent : '') + '</span>' + SETA; botao.classList.toggle('filtrando', sel.selectedIndex > 0 && sel.dataset.f !== 'pessoa'); };
    texto();
    sel.parentNode.insertBefore(caixa, sel); caixa.append(botao, sel);
    sel.classList.add('sel-oculto'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.addEventListener('change', texto);
    botao.onclick = (e) => { e.stopPropagation(); if (selAberto && selAberto.sel === sel) return fecharSel(); abrirSel(sel, botao); };
    botao.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!selAberto) abrirSel(sel, botao); } };
  }
}
function abrirSel(sel, botao) {
  fecharSel();
  const menu = document.createElement('div');
  menu.className = 'sel-menu'; menu.setAttribute('role', 'listbox');
  const itens = [];
  let html = '';
  const longa = sel.options.length > 12;
  if (longa) html += '<input class="sel-busca" type="search" placeholder="Buscar" aria-label="Buscar na lista">';
  html += '<div class="sel-itens">';
  for (const filho of sel.children) {
    const opcoes = filho.tagName === 'OPTGROUP' ? [...filho.children] : [filho];
    if (filho.tagName === 'OPTGROUP') html += '<div class="sel-grupo">' + esc(filho.label) + '</div>';
    for (const o of opcoes) {
      const i = itens.length; itens.push(o);
      html += '<div class="sel-item' + (o.selected ? ' escolhido' : '') + (filho.tagName === 'OPTGROUP' ? ' dentro' : '') + '" role="option" aria-selected="' + o.selected + '" data-i="' + i + '">' + MARCA + '<span>' + esc(o.textContent) + '</span></div>';
    }
  }
  menu.innerHTML = html + '</div>';
  document.body.appendChild(menu);
  const r = botao.getBoundingClientRect();
  const larg = Math.max(r.width, 220);
  menu.style.minWidth = larg + 'px';
  const esquerda = Math.min(r.left, document.documentElement.clientWidth - menu.offsetWidth - 8);
  menu.style.left = Math.max(8, esquerda) + 'px';
  const embaixo = innerHeight - r.bottom - 12, emcima = r.top - 12;
  if (embaixo < 260 && emcima > embaixo) { menu.style.bottom = (innerHeight - r.top + 6) + 'px'; menu.style.maxHeight = Math.min(420, emcima) + 'px'; }
  else { menu.style.top = (r.bottom + 6) + 'px'; menu.style.maxHeight = Math.min(420, embaixo) + 'px'; }
  botao.setAttribute('aria-expanded', 'true'); botao.classList.add('aberto');
  selAberto = { sel, botao, menu };
  const els = [...menu.querySelectorAll('.sel-item')];
  let foco = Math.max(0, els.findIndex(e => e.classList.contains('escolhido')));
  const visiveis = () => els.filter(e => !e.hidden);
  const marcar = (el) => { els.forEach(e => e.classList.toggle('foco', e === el)); if (el) el.scrollIntoView({ block: 'nearest' }); };
  marcar(els[foco]);
  const escolher = (el) => {
    const o = itens[+el.dataset.i];
    fecharSel(); botao.focus();
    if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  menu.onclick = (e) => { const el = e.target.closest('.sel-item'); if (el) escolher(el); };
  menu.onmousemove = (e) => { const el = e.target.closest('.sel-item'); if (el) marcar(el); };
  const busca = menu.querySelector('.sel-busca');
  if (busca) {
    busca.oninput = () => {
      const q = semAcento(busca.value.trim());
      els.forEach(e => { e.hidden = !!q && !semAcento(e.textContent).includes(q); });
      menu.querySelectorAll('.sel-grupo').forEach(g => { g.hidden = !!q; });
      marcar(visiveis()[0]);
    };
    if (!matchMedia('(pointer:coarse)').matches) busca.focus();
  }
  menu.onkeydown = botao.onkeydown = (e) => {
    const vs = visiveis(); const atual = vs.findIndex(x => x.classList.contains('foco'));
    if (e.key === 'ArrowDown') { e.preventDefault(); marcar(vs[Math.min(vs.length - 1, atual + 1)]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(vs[Math.max(0, atual - 1)]); }
    else if (e.key === 'Enter') { e.preventDefault(); if (vs[atual]) escolher(vs[atual]); }
    else if (e.key === 'Escape' || e.key === 'Tab') { fecharSel(); if (e.key === 'Escape') botao.focus(); }
  };
}
document.addEventListener('click', (e) => { if (selAberto && !selAberto.menu.contains(e.target)) fecharSel(); });
addEventListener('scroll', (e) => { if (selAberto && !selAberto.menu.contains(e.target)) fecharSel(); }, true);
addEventListener('resize', () => fecharSel());

// No celular "Instalar app" e "Sair" vao para o fim da pagina, em vez de ficar por cima do titulo.
const telaPequena = matchMedia('(max-width:820px)');
function posicionarAcoes() {
  const a = $('.acoes-rail');
  if (telaPequena.matches) { if (a.parentElement.tagName !== 'MAIN') $('main').appendChild(a); }
  else if (a.parentElement.tagName === 'MAIN') $('.rail').insertBefore(a, $('#rodape'));
}

if (D) {
  construir();
  atualizarRodape();
  ligarEdicao();
  posicionarAcoes();
  telaPequena.addEventListener('change', posicionarAcoes);
  addEventListener('hashchange', render);
  // Graficos sao desenhados na largura da tela: redesenha quando a largura muda (girar o celular),
  // mas nao quando so a altura muda (o teclado abrindo).
  let larg = innerWidth, t;
  addEventListener('resize', () => { if (Math.abs(innerWidth - larg) < 40) return; larg = innerWidth; clearTimeout(t); t = setTimeout(render, 200); });
  render();
}
