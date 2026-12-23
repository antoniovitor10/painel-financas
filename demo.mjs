/* Dados ficticios para abrir o painel sem conectar banco nenhum. Tudo aqui e inventado. */
const pad = n => String(n).padStart(2, '0');
const somaMes = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function gerarDemo(agora = new Date()) {
  const hoje = agora.toLocaleDateString('sv-SE'), atual = hoje.slice(0, 7);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const entre = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
  const de = a => a[Math.floor(rnd() * a.length)];
  const CARTOES = ['Cartão Azul', 'Cartão Verde'], CONTA = 'conta Banco Exemplo', VENCE = 10;
  const lancamentos = []; let id = 1;
  const por = (data, origem, descricao, categoria, valor, extra = {}) => {
    const cartao = origem.startsWith('cartão ');
    // Compra no cartao vai para a fatura que vence dia 10 do mes seguinte.
    const vence = cartao ? somaMes(data.slice(0, 7), 1) + '-' + pad(VENCE) : '';
    lancamentos.push({
      id: id++, data, mes: data.slice(0, 7), origem, descricao, categoria, valor, tipo: valor < 0 ? 'despesa' : 'receita',
      fatura: cartao ? origem.slice(7) + ' ' + vence : '', fatura_vence: vence, pago: data <= hoje ? 'sim' : 'não', parcela: '', ...extra,
    });
  };
  const VARIAVEIS = [
    ['Supermercado Exemplo', 'Mercado', 60, 320, 5], ['Padaria da Esquina', 'Lanches e besteiras', 12, 45, 6], ['Restaurante Modelo', 'Bares e restaurantes', 45, 160, 3],
    ['Corrida de aplicativo', 'Transporte', 9, 38, 7], ['Farmácia Exemplo', 'Saúde', 25, 140, 2], ['Loja de roupas', 'Roupas', 80, 260, 1], ['Cinema', 'Lazer', 30, 90, 1],
  ];
  for (let k = -6; k <= 0; k++) {
    const m = somaMes(atual, k), dia = d => m + '-' + pad(d), so = (d, f) => { if (dia(d) <= hoje) f(dia(d)); };
    so(5, d => por(d, CONTA, 'Salário', 'Salário', 6200));
    so(5, d => por(d, CONTA, 'Aluguel', 'Casa', -1450));
    if (k % 2 === 0) so(18, d => por(d, CONTA, 'Trabalho extra', 'Outras receitas', entre(400, 1100)));
    so(12, d => por(d, CONTA, 'Internet', 'Casa', -99.9));
    so(20, d => por(d, CONTA, 'Conta de energia', 'Casa', -entre(150, 210)));
    so(8, d => por(d, 'cartão ' + CARTOES[0], 'Streaming de filmes', 'Assinaturas e serviços', -39.9));
    so(15, d => por(d, 'cartão ' + CARTOES[0], 'Academia', 'Saúde', -119.9));
    for (const [desc, cat, a, b, n] of VARIAVEIS) for (let i = 0; i < n; i++) { const d = 1 + Math.floor(rnd() * 28), v = -entre(a, b), c = de(CARTOES); so(d, x => por(x, 'cartão ' + c, desc, cat, v)); }
    so(14, d => por(d, 'cartão ' + CARTOES[1], 'Presente encomendado', 'Compras para terceiros', -entre(80, 200), { pessoas: ['Pessoa A'] }));
    if (k < 0) so(22, d => por(d, CONTA, 'Pix da Pessoa A', 'Acertos e reembolsos', entre(60, 150), { pessoas: ['Pessoa A'] }));
  }
  for (const [desc, cat, v, tot, ini] of [['Notebook', 'Compras', 329.9, 10, -4], ['Geladeira', 'Casa', 245, 8, -2]])
    for (let p = 0; p < tot; p++) por(somaMes(atual, ini + p) + '-03', 'cartão ' + CARTOES[0], desc, cat, -v, { parcela: `${p + 1}/${tot}` });

  const faturas = [];
  for (const chave of [...new Set(lancamentos.map(l => l.fatura).filter(Boolean))]) {
    const itens = lancamentos.filter(l => l.fatura === chave), vence = itens[0].fatura_vence, mes = somaMes(vence.slice(0, 7), -1);
    const valor = Math.round(-itens.reduce((a, l) => a + l.valor, 0) * 100) / 100, paga = vence <= hoje;
    faturas.push({ cartao: itens[0].origem.slice(7), vence, vence_real: vence, inicio: mes + '-01', fim: new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).toISOString().slice(0, 10), valor, pago: paga ? valor : 0, saldo: paga ? 0 : valor, itens: itens.length, situacao: paga ? 'paga' : 'em aberto' });
    if (paga) lancamentos.push({ id: id++, data: vence, mes: vence.slice(0, 7), origem: CONTA, descricao: 'Pagamento de fatura ' + itens[0].origem.slice(7), categoria: 'Pagamento de fatura', valor: -valor, tipo: 'interna', fatura: '', fatura_vence: '', pago: 'sim', parcela: '' });
  }
  faturas.sort((a, b) => a.vence.localeCompare(b.vence));
  lancamentos.sort((a, b) => b.data.localeCompare(a.data));

  const vencimentos = faturas.filter(f => f.saldo > 0).map(f => ({ data: f.vence, descricao: 'Fatura ' + f.cartao, origem: 'cartão ' + f.cartao, tipo: 'fatura de cartão', valor: f.saldo, periodo: `${f.inicio} a ${f.fim}`, situacao: 'em aberto' }));
  for (let k = 0; k <= 3; k++) for (const [d, desc, v] of [['05', 'Aluguel', 1450], ['12', 'Internet', 99.9], ['20', 'Conta de energia', 180]]) {
    const data = somaMes(atual, k) + '-' + d;
    if (data > hoje) vencimentos.push({ data, descricao: desc, origem: 'previsto pelo histórico', tipo: 'boleto previsto', valor: v, periodo: 'Casa', situacao: 'estimativa' });
  }
  const RECEITAS = ['Salário', 'Outras receitas', 'Acertos e reembolsos'];
  const nomes = [...new Set([...lancamentos.map(l => l.categoria), 'Educação', 'Não identificado'])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return { geradoEm: agora.toISOString(), lancamentos, faturas, vencimentos, categorias: nomes.map((nome, i) => ({ id: i + 1, nome, tipo: RECEITAS.includes(nome) ? 'receita' : 'despesa' })), pessoas: ['Pessoa A'] };
}
