/* demo.js · modo demonstração, 100% no navegador (sem Supabase). Só é carregado quando localStorage.va_demo === '1'.

   Ligar:  abrir o app com ?demo=1   ·   desligar: ?demo=0   ·   recriar os dados de exemplo: ?demo=reset
   Os dados ficam em localStorage('va_demo_dados'); o login aceita qualquer e-mail e senha.

   Imita o suficiente do supabase-js v2 para as telas funcionarem:
     sb.auth.getSession() · onAuthStateChange(cb) · signInWithPassword({email,password}) · signOut() · getUser()
     sb.from(tabela)
       .select(colunas = '*', { count, head })   colunas aceita "*", "a,b", "alias:col" e relações "categorias(nome)"
                                                 (muitos-para-um por <singular>_id, ou um-para-muitos pelo inverso)
       .insert(obj|lista) · .update(obj) · .upsert(obj|lista, { onConflict }) · .delete()   (+ .select() para devolver as linhas)
       .eq .neq .gt .gte .lt .lte .in .is .like .ilike .not(col, op, v) .or('a.eq.1,b.ilike.*x*') .match(obj) .filter(col, op, v)
       .order(col, { ascending }) · .limit(n) · .range(de, ate) · .single() · .maybeSingle() · .throwOnError()
       → await devolve { data, error, count }  (igual ao supabase-js; o helper q() do sb.js funciona igual)
     sb.rpc(nome, args) → as funções do contrato §3, em versão simplificada (custos, estoque, caixa, relatórios).
   Views: v_produtos e v_insumos são calculadas na hora.
   Regras imitadas: unique de categorias (tipo, nome) e bloqueio de exclusão de registro referenciado (FK). */

import { hojeISO, somarDias } from './ui.js';

const CHAVE = 'va_demo_dados';
export const DEMO_UID = '00000000-0000-4000-8000-000000000000';
const ESPERA = 90; // ms: simula a rede para os estados "carregando" aparecerem
const r2 = n => Math.round((+n || 0) * 100) / 100;
const r4 = n => Math.round((+n || 0) * 1e4) / 1e4;
const agora = () => new Date().toISOString();
const diaDe = ts => hojeISO(new Date(ts));

const SINGULAR = {
  categorias: 'categoria', fornecedores: 'fornecedor', insumos: 'insumo', produtos: 'produto', compras: 'compra',
  producoes: 'producao', vendas: 'venda', caixas: 'caixa', encomendas: 'encomenda', formas_pagamento: 'forma',
  despesas: 'despesa', itens_venda: 'item_venda', pagamentos: 'pagamento', itens_compra: 'item_compra',
  itens_encomenda: 'item_encomenda', ficha_tecnica: 'ficha', precos_fornecedor: 'preco',
  movimentos_estoque: 'movimento', movimentos_caixa: 'movimento_caixa', configuracoes: 'configuracao'
};
const TABELAS = Object.keys(SINGULAR);
const PADROES = {
  categorias: { ordem: 0, ativo: true },
  fornecedores: { ativo: true },
  insumos: { estoque_atual: 0, custo_medio: 0, estoque_minimo: 0, ativo: true },
  produtos: { controle: 'producao', rendimento_pct: 100, preco_venda: 0, margem_alvo_pct: null, estoque_pronto: 0, custo_pronto: 0, ordem: 0, cor: null, ativo: true },
  formas_pagamento: { taxa_pct: 0, ordem: 0, ativo: true },
  despesas: { pago: true, pago_do_caixa: false, recorrente: false, tipo: 'variavel' },
  encomendas: { status: 'aberta', sinal: 0, total_previsto: 0 },
  caixas: { valor_abertura: 0, fechado_em: null },
  compras: { pago_do_caixa: false },
  vendas: { desconto: 0, status: 'paga' }
};

// ------------------------------------------------------------------ dados de exemplo
function aleatorio(semente) { let s = semente >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function dadosExemplo() {
  const db = Object.fromEntries(TABELAS.map(t => [t, []]));
  const seq = {};
  const add = (t, o) => { seq[t] = (seq[t] || 0) + 1; const l = { id: seq[t], owner: DEMO_UID, criado_em: o.criado_em || agora(), ...(PADROES[t] || {}), ...o }; db[t].push(l); return l; };
  const hoje = hojeISO();
  db.configuracoes.push({ owner: DEMO_UID, nome_negocio: 'Assados do Zé', pix_chave: 'pix@assadosdoze.com.br', pix_nome: 'ASSADOS DO ZE', pix_cidade: 'SAO PAULO', impostos_pct: 6, despesas_fixas_pct: 15, margem_padrao_pct: 20, taxa_media_pct: 2, arredondamento: 0.9, ultimo_backup_em: null, criado_em: agora() });

  const cat = {};
  [['insumo', ['Carnes', 'Temperos', 'Embalagens', 'Carvão e gás', 'Revenda', 'Outros']],
   ['produto', ['Assados', 'Acompanhamentos', 'Bebidas']],
   ['despesa', ['Aluguel', 'Energia', 'Água', 'Gás e carvão', 'DAS', 'Pró-labore', 'Manutenção', 'Outras']]]
    .forEach(([tipo, nomes]) => nomes.forEach((nome, i) => { cat[nome] = add('categorias', { tipo, nome, ordem: i }).id; }));

  const fp = {};
  [['Dinheiro', 'dinheiro', 0], ['Pix', 'pix', 0], ['Débito', 'cartao', 1.99], ['Crédito', 'cartao', 4.99]]
    .forEach(([nome, tipo, taxa], i) => { fp[tipo === 'cartao' ? nome : tipo] = add('formas_pagamento', { nome, tipo, taxa_pct: taxa, ordem: i }); });

  const forn = {
    granja: add('fornecedores', { nome: 'Granja Boa Vista', telefone: '(11) 98888-1111', contato: 'Marcos' }),
    frigo: add('fornecedores', { nome: 'Frigorífico Central', telefone: '(11) 97777-2222', contato: 'Ana' }),
    atac: add('fornecedores', { nome: 'Atacadão do Bairro', telefone: '(11) 3333-4444' })
  };
  const ins = {};
  [['frango', 'Frango inteiro cru', 'Carnes', 'un', 46, 18.5, 20, 'granja'],
   ['costela', 'Costela bovina', 'Carnes', 'kg', 22, 38, 10, 'frigo'],
   ['tempero', 'Tempero da casa', 'Temperos', 'kg', 3.2, 32, 2, 'atac'],
   ['farinha', 'Farinha de mandioca', 'Outros', 'kg', 6, 8, 3, 'atac'],
   ['maionese', 'Maionese (base)', 'Outros', 'kg', 1.5, 22, 2, 'atac'],
   ['emb', 'Embalagem térmica', 'Embalagens', 'un', 140, 1.2, 50, 'atac'],
   ['pote', 'Pote 500 ml', 'Embalagens', 'un', 18, 0.6, 40, 'atac'],
   ['carvao', 'Carvão', 'Carvão e gás', 'kg', 25, 6, 10, 'atac'],
   ['refri', 'Refrigerante lata', 'Revenda', 'un', 30, 3.2, 24, 'atac']]
    .forEach(([k, nome, c, unidade, est, custo, min, f]) => {
      ins[k] = add('insumos', { nome, categoria_id: cat[c], unidade, estoque_atual: est, custo_medio: custo, estoque_minimo: min, fornecedor_id: forn[f].id, observacao: null });
      add('precos_fornecedor', { fornecedor_id: forn[f].id, insumo_id: ins[k].id, preco: custo, atualizado_em: agora() });
    });
  const prod = {};
  [['frango', 'Frango assado', 'Assados', 'un', 'producao', 100, 45.9, 14, 'var(--g1)'],
   ['meio', 'Meio frango', 'Assados', 'un', 'producao', 100, 25.9, 6, 'var(--g1)'],
   ['costela', 'Costela assada', 'Assados', 'kg', 'producao', 60, 89.9, 7.4, 'var(--g2)'],
   ['farofa', 'Farofa', 'Acompanhamentos', 'un', 'venda', 100, 10, 0, 'var(--g3)'],
   ['maionese', 'Maionese', 'Acompanhamentos', 'un', 'venda', 100, 12, 0, 'var(--g3)'],
   ['refri', 'Refrigerante lata', 'Bebidas', 'un', 'venda', 100, 6, 0, 'var(--g5)']]
    .forEach(([k, nome, c, un, ctrl, rend, preco, est, cor], i) => { prod[k] = add('produtos', { nome, categoria_id: cat[c], unidade_venda: un, controle: ctrl, rendimento_pct: rend, preco_venda: preco, estoque_pronto: est, ordem: i, cor, descricao: null }); });
  const ficha = (p, i, qq) => add('ficha_tecnica', { produto_id: prod[p].id, insumo_id: ins[i].id, quantidade: qq });
  ficha('frango', 'frango', 1); ficha('frango', 'tempero', 0.05); ficha('frango', 'emb', 1); ficha('frango', 'carvao', 0.4);
  ficha('meio', 'frango', 0.5); ficha('meio', 'tempero', 0.025); ficha('meio', 'emb', 1); ficha('meio', 'carvao', 0.2);
  ficha('costela', 'costela', 1); ficha('costela', 'tempero', 0.03); ficha('costela', 'carvao', 0.5); ficha('costela', 'emb', 0.5);
  ficha('farofa', 'farinha', 0.15); ficha('farofa', 'pote', 1);
  ficha('maionese', 'maionese', 0.2); ficha('maionese', 'pote', 1);
  ficha('refri', 'refri', 1);
  for (const p of db.produtos) p.custo_pronto = p.controle === 'producao' ? custoProduto(db, p.id) : 0;

  // 30 dias de vendas
  const rnd = aleatorio(20261221);
  const formas = [fp.dinheiro, fp.pix, fp.pix, fp['Débito'], fp['Crédito'], fp.pix];
  for (let d = 29; d >= 0; d--) {
    const dia = somarDias(hoje, -d);
    const dow = new Date(dia + 'T12:00:00').getDay();
    const fimSemana = dow === 0 || dow === 6;
    const nVendas = d === 0 ? 9 : Math.round((fimSemana ? 26 : 12) + rnd() * 8);
    const caixa = add('caixas', { aberto_em: `${dia}T13:00:00.000Z`, fechado_em: d === 0 ? null : `${dia}T22:30:00.000Z`, valor_abertura: 100, observacao: null });
    for (let v = 0; v < nVendas; v++) {
      const minuto = 13 * 60 + Math.floor(rnd() * 9 * 60);
      let ts = `${dia}T${String(Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}:00.000Z`;
      if (d === 0) ts = new Date(Date.now() - (nVendas - v) * 11 * 60000).toISOString();
      const itens = [];
      const r = rnd();
      if (r < 0.55) itens.push([prod.frango, 1]); else if (r < 0.75) itens.push([prod.meio, 1]); else if (r < 0.92) itens.push([prod.costela, Math.round((0.5 + rnd()) * 1000) / 1000]); else itens.push([prod.frango, 2]);
      if (rnd() < 0.5) itens.push([prod.farofa, 1]);
      if (rnd() < 0.3) itens.push([prod.maionese, 1]);
      if (rnd() < 0.4) itens.push([prod.refri, rnd() < 0.3 ? 2 : 1]);
      const forma = formas[Math.floor(rnd() * formas.length)];
      const pendente = d === 0 && forma.tipo === 'pix' && v >= nVendas - 2;
      const venda = add('vendas', { data_hora: ts, criado_em: ts, caixa_id: caixa.id, encomenda_id: null, status: pendente ? 'pendente' : 'paga', subtotal: 0, desconto: 0, total: 0, custo_total: 0, taxas_total: 0, cliente: null, observacao: null, cancelada_em: null, motivo_cancelamento: null });
      let sub = 0, custo = 0;
      for (const [p, qq] of itens) {
        const cu = custoProduto(db, p.id);
        const st = r2(qq * p.preco_venda);
        add('itens_venda', { venda_id: venda.id, produto_id: p.id, descricao: p.nome, unidade: p.unidade_venda, quantidade: qq, preco_unitario: p.preco_venda, custo_unitario: cu, subtotal: st, criado_em: ts });
        sub += st; custo += cu * qq;
      }
      const taxa = r2(sub * forma.taxa_pct / 100);
      Object.assign(venda, { subtotal: r2(sub), total: r2(sub), custo_total: r2(custo), taxas_total: taxa });
      add('pagamentos', { venda_id: venda.id, forma_id: forma.id, forma_nome: forma.nome, tipo: forma.tipo, valor: r2(sub), troco: 0, taxa_pct: forma.taxa_pct, taxa_valor: taxa, confirmado: !pendente, antecipado: false, criado_em: ts });
      if (d === 3 && v === 2) Object.assign(venda, { status: 'cancelada', cancelada_em: ts, motivo_cancelamento: 'Cliente desistiu' });
    }
    if (d > 0) {
      const c = caixa; const esp = 100 + db.pagamentos.filter(p => p.tipo === 'dinheiro' && db.vendas.find(v => v.id === p.venda_id)?.caixa_id === c.id).reduce((a, p) => a + p.valor, 0);
      Object.assign(c, { esperado_dinheiro: r2(esp), contado_dinheiro: r2(esp - (d % 7 === 0 ? 5 : 0)), diferenca: d % 7 === 0 ? -5 : 0 });
    }
    add('producoes', { data: dia, produto_id: prod.frango.id, qtd_base: fimSemana ? 30 : 15, qtd_pronta: fimSemana ? 30 : 15, rendimento_real: null, custo_total: r2((fimSemana ? 30 : 15) * prod.frango.custo_pronto), custo_unitario: prod.frango.custo_pronto, observacao: null, criado_em: `${dia}T12:00:00.000Z` });
  }
  // despesas do mês
  const mes = hoje.slice(0, 8);
  [['Aluguel do ponto', 'Aluguel', 'fixa', 1800, '05', true], ['Conta de luz', 'Energia', 'fixa', 420, '10', true], ['Água', 'Água', 'fixa', 160, '10', true],
   ['DAS MEI', 'DAS', 'fixa', 75.6, '20', true], ['Gás', 'Gás e carvão', 'variavel', 380, '08', false], ['Conserto da churrasqueira', 'Manutenção', 'variavel', 250, '12', false]]
    .forEach(([descricao, c, tipo, valor, dia, rec]) => add('despesas', { data: mes + dia, descricao, categoria_id: cat[c], tipo, valor, pago: true, pago_do_caixa: false, caixa_id: null, recorrente: rec, observacao: null }));
  // encomendas
  const e1 = add('encomendas', { cliente: 'Dona Maria', telefone: '(11) 95555-1234', retirada_em: `${hoje}T15:00:00.000Z`, status: 'aberta', sinal: 20, sinal_forma_id: fp.pix.id, total_previsto: 101.8, observacao: 'Bem passado' });
  add('itens_encomenda', { encomenda_id: e1.id, produto_id: prod.frango.id, quantidade: 2, preco_unitario: 45.9, observacao: null });
  add('itens_encomenda', { encomenda_id: e1.id, produto_id: prod.farofa.id, quantidade: 1, preco_unitario: 10, observacao: null });
  const e2 = add('encomendas', { cliente: 'Carlos (obra)', telefone: '(11) 94444-9876', retirada_em: `${somarDias(hoje, 1)}T14:30:00.000Z`, status: 'aberta', sinal: 0, total_previsto: 179.8, observacao: null });
  add('itens_encomenda', { encomenda_id: e2.id, produto_id: prod.costela.id, quantidade: 2, preco_unitario: 89.9, observacao: null });
  return { db, seq };
}

// ------------------------------------------------------------------ regras de custo
function custoProduto(db, id) {
  const p = db.produtos.find(x => x.id === +id);
  if (!p) return 0;
  let c = 0;
  for (const f of db.ficha_tecnica.filter(x => x.produto_id === p.id)) {
    const i = db.insumos.find(x => x.id === f.insumo_id);
    c += (+f.quantidade || 0) * (+i?.custo_medio || 0);
  }
  if (p.unidade_venda === 'kg' && +p.rendimento_pct > 0) c = c / (p.rendimento_pct / 100);
  return r4(c);
}
function precoSugerido(cfg, custo, margem) {
  const div = 1 - ((+cfg.despesas_fixas_pct || 0) + (+cfg.impostos_pct || 0) + (+cfg.taxa_media_pct || 0) + (+margem || 0)) / 100;
  if (div <= 0) return null;
  let p = custo / div;
  const arr = +cfg.arredondamento || 0;
  if (arr > 0) { const base = Math.floor(p); p = base + arr >= p - 1e-9 ? base + arr : base + 1 + arr; }
  return r2(p);
}

// ------------------------------------------------------------------ banco em memória
class Banco {
  constructor() {
    const salvo = localStorage.getItem(CHAVE);
    let estado = null;
    try { estado = salvo && JSON.parse(salvo); } catch { estado = null; }
    if (!estado?.db) { estado = dadosExemplo(); }
    this.db = estado.db; this.seq = estado.seq;
    for (const t of TABELAS) this.db[t] ??= [];
    this.salvar();
  }
  salvar() { try { localStorage.setItem(CHAVE, JSON.stringify({ db: this.db, seq: this.seq })); } catch (e) { console.warn('demo: não salvou', e); } }
  proximo(t) { this.seq[t] = (this.seq[t] || 0) + 1; return this.seq[t]; }
  cfg() { return this.db.configuracoes[0] || {}; }
  linhas(t) {
    if (t === 'v_produtos') {
      const cfg = this.cfg();
      return this.db.produtos.map(p => {
        const custo = custoProduto(this.db, p.id);
        const preco = +p.preco_venda || 0;
        const enc = ((+cfg.despesas_fixas_pct || 0) + (+cfg.impostos_pct || 0) + (+cfg.taxa_media_pct || 0)) / 100;
        return { ...p, categoria_nome: this.db.categorias.find(c => c.id === p.categoria_id)?.nome ?? null, custo,
          margem_real_pct: preco > 0 ? r2((preco - custo - preco * enc) / preco * 100) : null,
          preco_sugerido: precoSugerido(cfg, custo, p.margem_alvo_pct ?? cfg.margem_padrao_pct) };
      });
    }
    if (t === 'v_insumos') {
      return this.db.insumos.map(i => ({ ...i, categoria_nome: this.db.categorias.find(c => c.id === i.categoria_id)?.nome ?? null,
        fornecedor_nome: this.db.fornecedores.find(f => f.id === i.fornecedor_id)?.nome ?? null,
        valor_estoque: r2(Math.max(+i.estoque_atual, 0) * i.custo_medio), abaixo_minimo: +i.estoque_atual < +i.estoque_minimo }));
    }
    if (!this.db[t]) throw { message: `relation "public.${t}" does not exist`, code: '42P01' };
    return this.db[t];
  }
}

// ------------------------------------------------------------------ seleção de colunas e relações
function dividir(s) {
  const out = []; let nivel = 0, atual = '';
  for (const ch of s) {
    if (ch === '(') nivel++;
    if (ch === ')') nivel--;
    if (ch === ',' && nivel === 0) { out.push(atual.trim()); atual = ''; } else atual += ch;
  }
  if (atual.trim()) out.push(atual.trim());
  return out;
}
function projetar(banco, tabela, linha, colunas) {
  const partes = dividir(colunas.replace(/\s+/g, ' '));
  if (!partes.length) return { ...linha };
  const out = {};
  for (const p of partes) {
    const m = p.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/s);
    if (m) {
      const [, alias, rel, sub] = m;
      const sing = SINGULAR[rel] || rel.replace(/s$/, '');
      const fk = sing + '_id';
      let val;
      if (fk in linha) {
        const alvo = banco.linhas(rel).find(x => x.id === linha[fk]);
        val = alvo ? projetar(banco, rel, alvo, sub) : null;
      } else {
        const inv = (SINGULAR[tabela] || tabela.replace(/s$/, '')) + '_id';
        val = banco.linhas(rel).filter(x => x[inv] === linha.id).map(x => projetar(banco, rel, x, sub));
      }
      out[alias || rel] = val;
    } else if (p === '*') Object.assign(out, linha);
    else {
      const [a, c] = p.includes(':') ? p.split(':') : [p, p];
      out[a.trim()] = linha[c.trim().replace(/::\w+$/, '')];
    }
  }
  return out;
}

// ------------------------------------------------------------------ filtros
const comoComparavel = v => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);
const likeRe = (pat, flags) => new RegExp('^' + String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*').replace(/_/g, '.') + '$', flags);
function testar(v, op, alvo) {
  const a = comoComparavel(v), b = comoComparavel(alvo);
  switch (op) {
    case 'eq': return a === b || (a !== null && b !== null && String(a) === String(b));
    case 'neq': return !testar(v, 'eq', alvo);
    case 'gt': return a !== null && a > b;
    case 'gte': return a !== null && a >= b;
    case 'lt': return a !== null && a < b;
    case 'lte': return a !== null && a <= b;
    case 'in': return (Array.isArray(alvo) ? alvo : String(alvo).replace(/^\(|\)$/g, '').split(',')).some(x => testar(v, 'eq', x));
    case 'is': return alvo === null || alvo === 'null' ? v === null || v === undefined : v === (alvo === 'true' ? true : alvo === 'false' ? false : alvo);
    case 'like': return v !== null && v !== undefined && likeRe(alvo).test(String(v));
    case 'ilike': return v !== null && v !== undefined && likeRe(alvo, 'i').test(String(v));
    default: return true;
  }
}
function parseOr(expr) {
  return dividir(expr).map(p => {
    const [col, op, ...resto] = p.split('.');
    let val = resto.join('.');
    if (op === 'in') val = val.replace(/^\(|\)$/g, '').split(',');
    return l => testar(l[col], op, val);
  });
}

class Consulta {
  constructor(banco, tabela) { Object.assign(this, { banco, tabela, op: 'select', filtros: [], ordens: [], cols: '*', retornar: false, lim: null, de: null, ate: null, modo: null, payload: null, opts: {} }); }
  select(cols = '*', opts = {}) { if (this.op === 'select') this.opts = opts; else this.retornar = true; this.cols = cols; return this; }
  insert(v) { this.op = 'insert'; this.payload = v; return this; }
  upsert(v, o = {}) { this.op = 'upsert'; this.payload = v; this.conflito = o.onConflict; return this; }
  update(v) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  filter(c, op, v) { this.filtros.push(l => testar(l[c], op, v)); return this; }
  eq(c, v) { return this.filter(c, 'eq', v); }
  neq(c, v) { return this.filter(c, 'neq', v); }
  gt(c, v) { return this.filter(c, 'gt', v); }
  gte(c, v) { return this.filter(c, 'gte', v); }
  lt(c, v) { return this.filter(c, 'lt', v); }
  lte(c, v) { return this.filter(c, 'lte', v); }
  in(c, v) { return this.filter(c, 'in', v); }
  is(c, v) { return this.filter(c, 'is', v); }
  like(c, v) { return this.filter(c, 'like', v); }
  ilike(c, v) { return this.filter(c, 'ilike', v); }
  not(c, op, v) { this.filtros.push(l => !testar(l[c], op, v)); return this; }
  or(expr) { const fs = parseOr(expr); this.filtros.push(l => fs.some(f => f(l))); return this; }
  match(o) { Object.entries(o).forEach(([c, v]) => this.eq(c, v)); return this; }
  order(c, { ascending = true, nullsFirst = false } = {}) { this.ordens.push({ c, asc: ascending, nf: nullsFirst }); return this; }
  limit(n) { this.lim = n; return this; }
  range(de, ate) { this.de = de; this.ate = ate; return this; }
  single() { this.modo = 'single'; return this; }
  maybeSingle() { this.modo = 'maybe'; return this; }
  throwOnError() { this.lancar = true; return this; }
  abortSignal() { return this; }
  returns() { return this; }
  then(ok, falha) {
    const p = new Promise(res => setTimeout(res, ESPERA)).then(() => {
      try { return this.executar(); } catch (e) { return { data: null, error: { message: e.message || String(e), code: e.code }, count: null, status: 400 }; }
    }).then(r => { if (this.lancar && r.error) throw r.error; return r; });
    return p.then(ok, falha);
  }
  executar() {
    const b = this.banco, t = this.tabela;
    const base = b.linhas(t);
    const filtra = l => this.filtros.every(f => f(l));
    let linhas;
    if (this.op === 'insert' || this.op === 'upsert') {
      const lista = Array.isArray(this.payload) ? this.payload : [this.payload];
      linhas = lista.map(o => {
        if (this.op === 'upsert') {
          const chaves = (this.conflito || (t === 'configuracoes' ? 'owner' : 'id')).split(',').map(s => s.trim());
          const exist = base.find(l => chaves.every(k => k === 'owner' || String(l[k]) === String(o[k])));
          if (exist) return Object.assign(exist, o);
        }
        validarUnico(b, t, o);
        const l = { ...(PADROES[t] || {}), ...o, owner: DEMO_UID, criado_em: agora() };
        if (t === 'despesas') gatilhoDespesa(b, l);
        if (t !== 'configuracoes') l.id = b.proximo(t);
        base.push(l);
        return l;
      });
      b.salvar();
    } else if (this.op === 'update') {
      linhas = base.filter(filtra);
      linhas.forEach(l => { const nova = { ...l, ...this.payload }; validarUnico(b, t, nova, l.id); if (t === 'despesas') gatilhoDespesa(b, nova); Object.assign(l, nova); });
      b.salvar();
    } else if (this.op === 'delete') {
      linhas = base.filter(filtra);
      linhas.forEach(l => validarExclusao(b, t, l));
      b.db[t] = base.filter(l => !linhas.includes(l));
      b.salvar();
    } else {
      linhas = base.filter(filtra);
    }
    const count = linhas.length;
    if (this.op === 'select' || this.retornar) {
      linhas = [...linhas];
      for (const o of [...this.ordens].reverse()) {
        linhas.sort((x, y) => {
          const a = x[o.c], c = y[o.c];
          if (a === c) return 0;
          if (a === null || a === undefined) return o.nf ? -1 : 1;
          if (c === null || c === undefined) return o.nf ? 1 : -1;
          return (a < c ? -1 : 1) * (o.asc ? 1 : -1);
        });
      }
      if (this.de !== null) linhas = linhas.slice(this.de, this.ate + 1);
      if (this.lim !== null) linhas = linhas.slice(0, this.lim);
      linhas = linhas.map(l => projetar(b, t, JSON.parse(JSON.stringify(l)), this.cols));
    } else linhas = null;
    if (this.opts.head) linhas = null;
    let data = linhas;
    if (this.modo) {
      if (linhas.length > 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count, status: 406 };
      if (!linhas.length && this.modo === 'single') return { data: null, error: { message: 'Registro não encontrado.', code: 'PGRST116' }, count, status: 406 };
      data = linhas[0] ?? null;
    }
    return { data, error: null, count: this.opts.count ? count : null, status: 200 };
  }
}
// imita o trigger _despesa_caixa() do banco
function gatilhoDespesa(b, l) {
  if (l.pago_do_caixa && !l.caixa_id) {
    l.caixa_id = b.db.caixas.find(c => !c.fechado_em)?.id ?? null;
    if (!l.caixa_id) throw { message: 'Não há caixa aberto. Abra o caixa ou desmarque "pago do caixa".', code: 'P0001' };
  } else if (!l.pago_do_caixa) l.caixa_id = null;
  if (l.pago_do_caixa) l.pago = true;
}
function validarUnico(b, t, o, ignorarId) {
  if (t === 'categorias' && b.db.categorias.some(c => c.id !== ignorarId && c.tipo === o.tipo && String(c.nome).toLowerCase() === String(o.nome).toLowerCase()))
    throw { message: 'duplicate key value violates unique constraint "categorias_owner_tipo_nome_key"', code: '23505' };
}
function validarExclusao(b, t, l) {
  const fk = (SINGULAR[t] || '') + '_id';
  const cascata = { produtos: ['ficha_tecnica'], vendas: ['itens_venda', 'pagamentos'], compras: ['itens_compra'], encomendas: ['itens_encomenda'] }[t] || [];
  for (const outra of TABELAS) {
    if (outra === t || cascata.includes(outra)) continue;
    const usa = b.db[outra].some(x => x[fk] === l.id || (t === 'formas_pagamento' && x.sinal_forma_id === l.id));
    if (usa) throw { message: `update or delete on table "${t}" violates foreign key constraint on table "${outra}"`, code: '23503' };
  }
  for (const c of cascata) b.db[c] = b.db[c].filter(x => x[fk] !== l.id);
}

// ------------------------------------------------------------------ RPCs (versões simplificadas do contrato §3)
function erro(msg) { const e = new Error(msg); e.code = 'P0001'; throw e; }

function criarRPCs(b) {
  const db = b.db;
  const cfg = () => b.cfg();
  const novo = (t, o) => { const l = { id: b.proximo(t), owner: DEMO_UID, criado_em: agora(), ...(PADROES[t] || {}), ...o }; db[t].push(l); return l; };
  const caixaAberto = () => db.caixas.find(c => !c.fechado_em) || null;
  const mov = o => novo('movimentos_estoque', { data_hora: agora(), observacao: null, ...o });
  const baixarInsumos = (produto, qq, tipo, origem, origemId) => {
    for (const f of db.ficha_tecnica.filter(x => x.produto_id === produto.id)) {
      const i = db.insumos.find(x => x.id === f.insumo_id); if (!i) continue;
      const q = r4(f.quantidade * qq);
      i.estoque_atual = r4(i.estoque_atual - q);
      mov({ insumo_id: i.id, tipo, quantidade: -q, custo_unitario: i.custo_medio, origem, origem_id: origemId });
    }
  };
  const vendasValidas = (ini, fim) => db.vendas.filter(v => v.status !== 'cancelada' && diaDe(v.data_hora) >= ini && diaDe(v.data_hora) <= fim);
  const chavePeriodo = (dia, agrupar) => {
    if (agrupar === 'mes') return dia.slice(0, 8) + '01';
    if (agrupar === 'semana') { const d = new Date(dia + 'T12:00:00'); const dw = (d.getDay() + 6) % 7; return somarDias(dia, -dw); }
    return dia;
  };

  return {
    hoje: () => hojeISO(),
    garantir_configuracao: () => null,
    custo_produto: ({ p_id }) => custoProduto(db, p_id),

    registrar_venda: ({ p }) => {
      const itens = p.itens || [], pags = p.pagamentos || [];
      if (!itens.length) erro('O carrinho está vazio.');
      const enc = p.encomenda_id ? db.encomendas.find(x => x.id === +p.encomenda_id) : null;
      if (p.encomenda_id && !enc) erro('Encomenda não encontrada.');
      if (enc?.status === 'entregue') erro('Esta encomenda já foi entregue.');
      if (enc?.status === 'cancelada') erro('Esta encomenda está cancelada.');
      for (const i of itens) if (i.preco_unitario === null || i.preco_unitario === undefined || i.preco_unitario === '') i.preco_unitario = db.produtos.find(x => x.id === +i.produto_id)?.preco_venda ?? 0;
      const sub = r2(itens.reduce((a, i) => a + r2(i.quantidade * i.preco_unitario), 0));
      if ((+p.desconto || 0) > sub) erro(`O desconto (R$ ${(+p.desconto).toFixed(2)}) é maior que o valor dos itens (R$ ${sub.toFixed(2)}).`);
      const total = r2(sub - (+p.desconto || 0));
      const pago = r2(pags.reduce((a, x) => a + +x.valor, 0));
      if (Math.abs(pago - total) > 0.01) erro(`Os pagamentos (${pago.toFixed(2)}) não fecham com o total (${total.toFixed(2)}).`);
      const venda = novo('vendas', { data_hora: agora(), caixa_id: caixaAberto()?.id ?? null, encomenda_id: p.encomenda_id ?? null, status: 'paga', subtotal: sub, desconto: +p.desconto || 0, total, custo_total: 0, taxas_total: 0, cliente: p.cliente || enc?.cliente || null, observacao: p.observacao ?? null, cancelada_em: null, motivo_cancelamento: null });
      let custo = 0;
      for (const it of itens) {
        const pr = db.produtos.find(x => x.id === +it.produto_id); if (!pr) erro('Produto não encontrado.');
        const cu = pr.controle === 'producao' && pr.custo_pronto > 0 ? pr.custo_pronto : custoProduto(db, pr.id);
        novo('itens_venda', { venda_id: venda.id, produto_id: pr.id, descricao: pr.nome, unidade: pr.unidade_venda, quantidade: +it.quantidade, preco_unitario: +it.preco_unitario, custo_unitario: cu, subtotal: r2(it.quantidade * it.preco_unitario) });
        custo += cu * it.quantidade;
        if (pr.controle === 'producao') { pr.estoque_pronto = r4(pr.estoque_pronto - it.quantidade); mov({ produto_id: pr.id, tipo: 'venda', quantidade: -it.quantidade, custo_unitario: cu, origem: 'venda', origem_id: venda.id }); }
        else baixarInsumos(pr, +it.quantidade, 'venda', 'venda', venda.id);
      }
      let taxas = 0, pendente = false;
      for (const pg of pags) {
        const f = db.formas_pagamento.find(x => x.id === +pg.forma_id); if (!f) erro('Forma de pagamento não encontrada.');
        const tv = r2(pg.valor * f.taxa_pct / 100); taxas += tv;
        const conf = f.tipo !== 'pix' || !!pg.antecipado; if (!conf) pendente = true;
        novo('pagamentos', { venda_id: venda.id, forma_id: f.id, forma_nome: f.nome, tipo: f.tipo, valor: r2(pg.valor), troco: +pg.troco || 0, taxa_pct: f.taxa_pct, taxa_valor: tv, confirmado: conf, antecipado: !!pg.antecipado });
      }
      Object.assign(venda, { custo_total: r2(custo), taxas_total: r2(taxas), status: pendente ? 'pendente' : 'paga' });
      if (p.encomenda_id) { const e = db.encomendas.find(x => x.id === +p.encomenda_id); if (e) Object.assign(e, { status: 'entregue', venda_id: venda.id }); }
      return { venda_id: venda.id, total, status: venda.status };
    },
    confirmar_pix: ({ p_venda_id }) => {
      const vv = db.vendas.find(x => x.id === +p_venda_id); if (!vv) erro('Venda não encontrada.');
      if (vv.status === 'cancelada') erro('Esta venda foi cancelada.');
      db.pagamentos.filter(x => x.venda_id === +p_venda_id && x.tipo === 'pix').forEach(x => { x.confirmado = true; });
      const v = db.vendas.find(x => x.id === +p_venda_id); if (v && v.status === 'pendente') v.status = 'paga';
      return null;
    },
    cancelar_venda: ({ p_venda_id, p_motivo }) => {
      const v = db.vendas.find(x => x.id === +p_venda_id); if (!v) erro('Venda não encontrada.');
      if (v.status === 'cancelada') erro('Esta venda já foi cancelada.');
      for (const m of db.movimentos_estoque.filter(x => x.origem === 'venda' && x.origem_id === v.id && x.tipo === 'venda')) {
        if (m.produto_id) { const pr = db.produtos.find(x => x.id === m.produto_id); pr.estoque_pronto = r4(pr.estoque_pronto - m.quantidade); }
        if (m.insumo_id) { const i = db.insumos.find(x => x.id === m.insumo_id); i.estoque_atual = r4(i.estoque_atual - m.quantidade); }
        mov({ produto_id: m.produto_id ?? null, insumo_id: m.insumo_id ?? null, tipo: 'estorno', quantidade: -m.quantidade, custo_unitario: m.custo_unitario, origem: 'venda', origem_id: v.id });
      }
      Object.assign(v, { status: 'cancelada', cancelada_em: agora(), motivo_cancelamento: p_motivo || null });
      if (v.encomenda_id) { const e = db.encomendas.find(x => x.id === v.encomenda_id); if (e && e.venda_id === v.id) Object.assign(e, { status: 'pronta', venda_id: null }); }
      return null;
    },

    abrir_caixa: ({ p_valor }) => { if (caixaAberto()) erro('Já existe um caixa aberto.'); return novo('caixas', { aberto_em: agora(), fechado_em: null, valor_abertura: +p_valor || 0, observacao: null }).id; },
    movimentar_caixa: ({ p }) => { const c = caixaAberto(); if (!c) erro('Abra o caixa primeiro.'); novo('movimentos_caixa', { caixa_id: c.id, data_hora: agora(), tipo: p.tipo, valor: +p.valor, motivo: p.motivo ?? null }); return null; },
    resumo_caixa: ({ p_caixa_id = null } = {}) => {
      const c = p_caixa_id ? db.caixas.find(x => x.id === +p_caixa_id) : caixaAberto();
      if (!c) return null;
      const vendas = db.vendas.filter(v => v.caixa_id === c.id && v.status !== 'cancelada');
      const ids = new Set(vendas.map(v => v.id));
      const pags = db.pagamentos.filter(p => ids.has(p.venda_id));
      const porForma = {};
      pags.forEach(p => { const k = p.forma_nome; porForma[k] ??= { forma_nome: k, tipo: p.tipo, valor: 0, qtd: 0 }; porForma[k].valor = r2(porForma[k].valor + p.valor); porForma[k].qtd++; });
      const soma = (arr, f) => r2(arr.reduce((a, x) => a + (+f(x) || 0), 0));
      const movs = db.movimentos_caixa.filter(m => m.caixa_id === c.id);
      const dinheiro = soma(pags.filter(p => p.tipo === 'dinheiro' && !p.antecipado), p => p.valor);
      const sinais = soma(db.encomendas.filter(e => e.sinal_caixa_id === c.id && db.formas_pagamento.find(f => f.id === e.sinal_forma_id)?.tipo === 'dinheiro'), e => e.sinal);
      const sup = soma(movs.filter(m => m.tipo === 'suprimento'), m => m.valor), san = soma(movs.filter(m => m.tipo === 'sangria'), m => m.valor);
      const compras = soma(db.compras.filter(x => x.caixa_id === c.id && x.pago_do_caixa), x => x.total);
      const desp = soma(db.despesas.filter(x => x.caixa_id === c.id && x.pago_do_caixa), x => x.valor);
      return { caixa_id: c.id, aberto_em: c.aberto_em, fechado_em: c.fechado_em, valor_abertura: c.valor_abertura, vendas_total: soma(vendas, v => v.total), vendas_qtd: vendas.length,
        por_forma: Object.values(porForma).sort((a, x) => x.valor - a.valor), dinheiro_vendas: dinheiro, sinais_dinheiro: sinais, suprimentos: sup, sangrias: san, compras_caixa: compras, despesas_caixa: desp,
        esperado_dinheiro: r2(+c.valor_abertura + dinheiro + sinais + sup - san - compras - desp),
        pix_pendente: soma(pags.filter(p => p.tipo === 'pix' && !p.confirmado), p => p.valor) };
    },
    fechar_caixa: ({ p_contado, p_observacao }, rpcs) => {
      const c = caixaAberto(); if (!c) erro('Não há caixa aberto.');
      const r = rpcs.resumo_caixa({ p_caixa_id: c.id });
      Object.assign(c, { fechado_em: agora(), esperado_dinheiro: r.esperado_dinheiro, contado_dinheiro: +p_contado, diferenca: r2(+p_contado - r.esperado_dinheiro), observacao: p_observacao ?? null });
      return rpcs.resumo_caixa({ p_caixa_id: c.id });
    },

    registrar_compra: ({ p }) => {
      const itens = p.itens || []; if (!itens.length) erro('A compra não tem itens.');
      let caixaId = null;
      if (p.pago_do_caixa) { caixaId = caixaAberto()?.id; if (!caixaId) erro('Para pagar do caixa, abra o caixa primeiro.'); }
      const compra = novo('compras', { data: p.data || hojeISO(), fornecedor_id: p.fornecedor_id ?? null, total: 0, pago_do_caixa: !!p.pago_do_caixa, caixa_id: caixaId, observacao: p.observacao ?? null });
      let total = 0; const altas = [], antesDe = new Map();
      if (itens.some(it => !(+it.quantidade > 0))) erro('A quantidade de cada item da compra deve ser maior que zero.');
      if (itens.some(it => +it.preco_unitario < 0)) erro('O preço de um item da compra não pode ser negativo.');
      for (const it of itens) {
        const i = db.insumos.find(x => x.id === +it.insumo_id); if (!i) erro('Insumo não encontrado.');
        const q = +it.quantidade, pr = +it.preco_unitario, st = r2(q * pr); total += st;
        novo('itens_compra', { compra_id: compra.id, insumo_id: i.id, quantidade: q, preco_unitario: pr, subtotal: st });
        if (!antesDe.has(i.id)) antesDe.set(i.id, i.custo_medio);
        i.custo_medio = i.estoque_atual <= 0 ? pr : r4((i.estoque_atual * i.custo_medio + q * pr) / (i.estoque_atual + q));
        i.estoque_atual = r4(i.estoque_atual + q);
        mov({ insumo_id: i.id, tipo: 'compra', quantidade: q, custo_unitario: pr, origem: 'compra', origem_id: compra.id });
        if (p.fornecedor_id) {
          const pf = db.precos_fornecedor.find(x => x.fornecedor_id === +p.fornecedor_id && x.insumo_id === i.id);
          if (pf) Object.assign(pf, { preco: pr, atualizado_em: agora() }); else novo('precos_fornecedor', { fornecedor_id: +p.fornecedor_id, insumo_id: i.id, preco: pr, atualizado_em: agora() });
        }
      }
      // como no SQL: uma linha por insumo, custo antes da compra × custo final, em ordem de nome
      for (const [id, antes] of antesDe) {
        const i = db.insumos.find(x => x.id === id), v = antes > 0 ? (i.custo_medio - antes) / antes * 100 : 0;
        if (v > 5) altas.push({ insumo_id: i.id, nome: i.nome, custo_antes: antes, custo_depois: i.custo_medio, variacao_pct: r2(v) });
      }
      altas.sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
      compra.total = r2(total);
      return { compra_id: compra.id, total: compra.total, altas };
    },
    excluir_compra: ({ p_id }) => {
      const c = db.compras.find(x => x.id === +p_id); if (!c) erro('Compra não encontrada.');
      for (const it of db.itens_compra.filter(x => x.compra_id === c.id)) {
        const i = db.insumos.find(x => x.id === it.insumo_id); if (i) i.estoque_atual = r4(i.estoque_atual - it.quantidade);
        mov({ insumo_id: it.insumo_id, tipo: 'estorno', quantidade: -it.quantidade, custo_unitario: it.preco_unitario, origem: 'compra', origem_id: c.id });
      }
      db.itens_compra = db.itens_compra.filter(x => x.compra_id !== c.id);
      db.compras = db.compras.filter(x => x.id !== c.id);
      return null;
    },
    registrar_producao: ({ p }) => {
      const pr = db.produtos.find(x => x.id === +p.produto_id); if (!pr) erro('Produto não encontrado.');
      if (pr.controle !== 'producao') erro(`"${pr.nome}" é baixado direto na venda e não precisa de produção.`);
      const base = +p.qtd_base; if (!(base > 0)) erro('Informe a quantidade produzida (maior que zero).');
      const pronta = p.qtd_pronta ? +p.qtd_pronta : pr.unidade_venda === 'kg' ? Math.round(base * (pr.rendimento_pct > 0 ? pr.rendimento_pct : 100) * 10) / 1000 : base;
      let custoTotal = 0;
      for (const f of db.ficha_tecnica.filter(x => x.produto_id === pr.id)) { const i = db.insumos.find(x => x.id === f.insumo_id); custoTotal += f.quantidade * base * (i?.custo_medio || 0); }
      const prod = novo('producoes', { data: p.data || hojeISO(), produto_id: pr.id, qtd_base: base, qtd_pronta: pronta, rendimento_real: pr.unidade_venda === 'kg' && p.qtd_pronta ? r2(pronta / base * 100) : null, custo_total: r2(custoTotal), custo_unitario: r4(custoTotal / pronta), observacao: p.observacao ?? null });
      baixarInsumos(pr, base, 'producao_consumo', 'producao', prod.id);
      pr.custo_pronto = pr.estoque_pronto <= 0 ? prod.custo_unitario : r4((pr.estoque_pronto * pr.custo_pronto + pronta * prod.custo_unitario) / (pr.estoque_pronto + pronta));
      pr.estoque_pronto = r4(pr.estoque_pronto + pronta);
      mov({ produto_id: pr.id, tipo: 'producao_entrada', quantidade: pronta, custo_unitario: prod.custo_unitario, origem: 'producao', origem_id: prod.id });
      if (prod.rendimento_real) {
        const ult = db.producoes.filter(x => x.produto_id === pr.id && x.rendimento_real).slice(-5);
        pr.rendimento_pct = r2(ult.reduce((a, x) => a + x.rendimento_real, 0) / ult.length);
      }
      return { producao_id: prod.id, custo_total: prod.custo_total, custo_unitario: prod.custo_unitario, qtd_pronta: pronta };
    },
    excluir_producao: ({ p_id }) => {
      const prod = db.producoes.find(x => x.id === +p_id); if (!prod) erro('Produção não encontrada.');
      for (const m of db.movimentos_estoque.filter(x => x.origem === 'producao' && x.origem_id === prod.id && x.tipo !== 'estorno')) {
        if (m.produto_id) { const pr = db.produtos.find(x => x.id === m.produto_id); pr.estoque_pronto = r4(pr.estoque_pronto - m.quantidade); }
        if (m.insumo_id) { const i = db.insumos.find(x => x.id === m.insumo_id); i.estoque_atual = r4(i.estoque_atual - m.quantidade); }
        mov({ produto_id: m.produto_id ?? null, insumo_id: m.insumo_id ?? null, tipo: 'estorno', quantidade: -m.quantidade, custo_unitario: m.custo_unitario, origem: 'producao', origem_id: prod.id });
      }
      db.producoes = db.producoes.filter(x => x.id !== prod.id);
      return null;
    },
    registrar_perda: ({ p }) => {
      const q = +p.quantidade;
      if (!(q > 0)) erro('A quantidade perdida deve ser maior que zero.');
      const prv = p.produto_id ? db.produtos.find(x => x.id === +p.produto_id) : null;
      if (prv && prv.controle !== 'producao') { baixarInsumos(prv, q * (prv.unidade_venda === 'kg' ? 100 / (prv.rendimento_pct > 0 ? prv.rendimento_pct : 100) : 1), 'perda', 'perda', null); return null; }
      if (p.produto_id) { const pr = db.produtos.find(x => x.id === +p.produto_id); pr.estoque_pronto = r4(pr.estoque_pronto - q); mov({ produto_id: pr.id, tipo: 'perda', quantidade: -q, custo_unitario: pr.custo_pronto || custoProduto(db, pr.id), origem: 'perda', observacao: p.observacao ?? null }); }
      else { const i = db.insumos.find(x => x.id === +p.insumo_id); i.estoque_atual = r4(i.estoque_atual - q); mov({ insumo_id: i.id, tipo: 'perda', quantidade: -q, custo_unitario: i.custo_medio, origem: 'perda', observacao: p.observacao ?? null }); }
      return null;
    },
    ajustar_estoque: ({ p }) => {
      const nova = +p.nova_quantidade;
      if (p.produto_id) { const pr = db.produtos.find(x => x.id === +p.produto_id); const dif = r4(nova - pr.estoque_pronto); pr.estoque_pronto = nova; mov({ produto_id: pr.id, tipo: 'ajuste', quantidade: dif, custo_unitario: pr.custo_pronto, origem: 'ajuste', observacao: p.observacao ?? null }); }
      else { const i = db.insumos.find(x => x.id === +p.insumo_id); const dif = r4(nova - i.estoque_atual); i.estoque_atual = nova; mov({ insumo_id: i.id, tipo: 'ajuste', quantidade: dif, custo_unitario: i.custo_medio, origem: 'ajuste', observacao: p.observacao ?? null }); }
      return null;
    },
    salvar_encomenda: ({ p }) => {
      const itens = p.itens || [];
      for (const i of itens) if (i.preco_unitario === null || i.preco_unitario === undefined || i.preco_unitario === '') i.preco_unitario = db.produtos.find(x => x.id === +i.produto_id)?.preco_venda ?? 0;
      const total = r2(itens.reduce((a, i) => a + r2(i.quantidade * i.preco_unitario), 0));
      let e = p.id ? db.encomendas.find(x => x.id === +p.id) : null;
      if (p.id && !e) erro('Encomenda não encontrada.');
      if (e && ['entregue', 'cancelada'].includes(e.status)) erro(`Encomenda ${e.status} não pode mais ser alterada.`);
      const dados = { cliente: (p.cliente || '').trim(), telefone: p.telefone ?? null, retirada_em: p.retirada_em, observacao: p.observacao ?? null, sinal: r2(p.sinal), sinal_forma_id: +p.sinal > 0 ? p.sinal_forma_id ?? null : null, total_previsto: total };
      if (!dados.cliente) erro('Informe o nome do cliente.');
      if (!dados.retirada_em) erro('Informe a data e a hora da retirada.');
      if (dados.sinal > 0 && !dados.sinal_forma_id) erro('Informe a forma de pagamento do sinal.');
      if (itens.some(i => !(+i.quantidade > 0))) erro('A quantidade de cada item da encomenda deve ser maior que zero.');
      if (e) { dados.sinal_caixa_id = !(dados.sinal > 0) ? null : (+e.sinal > 0 && e.sinal_caixa_id) ? e.sinal_caixa_id : caixaAberto()?.id ?? null; Object.assign(e, dados); db.itens_encomenda = db.itens_encomenda.filter(x => x.encomenda_id !== e.id); }
      else e = novo('encomendas', { ...dados, status: 'aberta', sinal_caixa_id: +p.sinal > 0 ? caixaAberto()?.id ?? null : null, venda_id: null });
      itens.forEach(i => novo('itens_encomenda', { encomenda_id: e.id, produto_id: +i.produto_id, quantidade: +i.quantidade, preco_unitario: +i.preco_unitario, observacao: i.observacao ?? null }));
      return e.id;
    },
    gerar_fixas_do_mes: ({ p_mes }) => {
      const mes = String(p_mes).slice(0, 8);
      const rec = db.despesas.filter(d => d.recorrente && d.data.slice(0, 8) < mes);
      if (!rec.length) return 0;
      const ultimoMes = rec.map(d => d.data.slice(0, 8)).sort().pop();
      let n = 0;
      for (const d of rec.filter(x => x.data.slice(0, 8) === ultimoMes)) {
        const igual = x => String(x.descricao).trim().toLowerCase() === String(d.descricao).trim().toLowerCase();
        if (db.despesas.some(x => x.data.slice(0, 8) === mes && igual(x))) continue;
        const ultimoDia = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).getDate();
        const { id, criado_em, ...resto } = d;
        novo('despesas', { ...resto, data: mes + String(Math.min(+d.data.slice(8, 10), ultimoDia)).padStart(2, '0'), pago: false, pago_do_caixa: false, caixa_id: null, recorrente: true }); n++;
      }
      return n;
    },

    resultado: ({ p_inicio, p_fim, p_agrupar = 'dia' }) => {
      const mapa = new Map();
      for (let d = p_inicio; d <= p_fim; d = somarDias(d, 1)) {
        const k = chavePeriodo(d, p_agrupar);
        if (!mapa.has(k)) mapa.set(k, { periodo: k, vendas_qtd: 0, receita: 0, descontos: 0, taxas: 0, cmv: 0, perdas: 0, despesas: 0, lucro: 0 });
      }
      for (const v of vendasValidas(p_inicio, p_fim)) { const r = mapa.get(chavePeriodo(diaDe(v.data_hora), p_agrupar)); r.vendas_qtd++; r.receita += v.total; r.descontos += v.desconto; r.taxas += v.taxas_total; r.cmv += v.custo_total; }
      for (const m of db.movimentos_estoque.filter(x => x.tipo === 'perda')) { const d = diaDe(m.data_hora); if (d >= p_inicio && d <= p_fim) mapa.get(chavePeriodo(d, p_agrupar)).perdas += Math.abs(m.quantidade * m.custo_unitario); }
      for (const x of db.despesas) if (x.data >= p_inicio && x.data <= p_fim) mapa.get(chavePeriodo(x.data, p_agrupar)).despesas += +x.valor;
      return [...mapa.values()].map(r => { for (const k of ['receita', 'descontos', 'taxas', 'cmv', 'perdas', 'despesas']) r[k] = r2(r[k]); r.lucro = r2(r.receita - r.taxas - r.cmv - r.perdas - r.despesas); return r; });
    },
    ranking_produtos: ({ p_inicio, p_fim }) => {
      const ids = new Set(vendasValidas(p_inicio, p_fim).map(v => v.id));
      const ag = {};
      for (const i of db.itens_venda.filter(x => ids.has(x.venda_id))) {
        ag[i.produto_id] ??= { produto_id: i.produto_id, nome: i.descricao, unidade: i.unidade, quantidade: 0, faturamento: 0, custo: 0 };
        const a = ag[i.produto_id]; a.quantidade = r4(a.quantidade + i.quantidade); a.faturamento += i.subtotal; a.custo += i.custo_unitario * i.quantidade;
      }
      const lista = Object.values(ag).sort((a, b) => b.faturamento - a.faturamento);
      const tot = lista.reduce((a, x) => a + x.faturamento, 0) || 1;
      let acum = 0;
      return lista.map(x => { const antes = acum; acum += x.faturamento; const lucro = x.faturamento - x.custo;
        return { ...x, faturamento: r2(x.faturamento), custo: r2(x.custo), lucro: r2(lucro), margem_pct: x.faturamento ? r2(lucro / x.faturamento * 100) : null, participacao_pct: r2(x.faturamento / tot * 100), classe_abc: antes / tot < 0.8 ? 'A' : antes / tot < 0.95 ? 'B' : 'C' }; });
    },
    pagamentos_periodo: ({ p_inicio, p_fim }) => {
      const ids = new Set(vendasValidas(p_inicio, p_fim).map(v => v.id));
      const ag = {};
      for (const p of db.pagamentos.filter(x => ids.has(x.venda_id))) { ag[p.forma_nome] ??= { forma_nome: p.forma_nome, tipo: p.tipo, qtd: 0, valor: 0, taxas: 0 }; ag[p.forma_nome].qtd++; ag[p.forma_nome].valor += p.valor; ag[p.forma_nome].taxas += p.taxa_valor; }
      return Object.values(ag).map(x => ({ ...x, valor: r2(x.valor), taxas: r2(x.taxas) })).sort((a, b) => b.valor - a.valor);
    },
    painel_hoje: () => {
      const hoje = hojeISO();
      const vs = vendasValidas(hoje, hoje);
      const total = r2(vs.reduce((a, v) => a + v.total, 0));
      const lucro = r2(vs.reduce((a, v) => a + v.total - v.custo_total - v.taxas_total, 0));
      const naoCanc = new Set(db.vendas.filter(v => v.status !== 'cancelada').map(v => v.id));
      const pend = db.pagamentos.filter(p => p.tipo === 'pix' && !p.confirmado && naoCanc.has(p.venda_id));
      const idsHoje = new Set(vs.map(v => v.id));
      return {
        vendas_total: total, vendas_qtd: vs.length, ticket_medio: vs.length ? r2(total / vs.length) : 0, lucro_bruto: lucro,
        pix_pendente_qtd: new Set(pend.map(p => p.venda_id)).size, pix_pendente_valor: r2(pend.reduce((a, p) => a + p.valor, 0)), caixa_aberto: !!caixaAberto(),
        encomendas_hoje: db.encomendas.filter(e => diaDe(e.retirada_em) === hoje && e.status !== 'cancelada').sort((a, b) => a.retirada_em.localeCompare(b.retirada_em)).map(e => ({ id: e.id, cliente: e.cliente, retirada_em: e.retirada_em, status: e.status, total_previsto: e.total_previsto })),
        estoque_baixo: db.insumos.filter(i => i.ativo && i.estoque_atual < i.estoque_minimo).sort((a, b) => a.nome.localeCompare(b.nome)).map(i => ({ id: i.id, nome: i.nome, estoque_atual: i.estoque_atual, estoque_minimo: i.estoque_minimo, unidade: i.unidade })),
        produtos_hoje: [...db.produtos].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)).map(p => ({ ativo: p.ativo, controle: p.controle, produto_id: p.id, nome: p.nome, unidade: p.unidade_venda,
          produzido: db.producoes.filter(x => x.produto_id === p.id && x.data === hoje).reduce((a, x) => a + x.qtd_pronta, 0),
          vendido: r4(db.itens_venda.filter(i => i.produto_id === p.id && idsHoje.has(i.venda_id)).reduce((a, i) => a + i.quantidade, 0)),
          estoque_pronto: p.estoque_pronto })).filter(x => (x.ativo && x.controle === 'producao') || x.produzido || x.vendido).map(({ ativo, controle, ...x }) => x),
        ultimos_14_dias: Array.from({ length: 14 }, (_, k) => {
          const d = somarDias(hoje, k - 13); const v = vendasValidas(d, d);
          return { dia: d, receita: r2(v.reduce((a, x) => a + x.total, 0)), lucro: r2(v.reduce((a, x) => a + x.total - x.custo_total - x.taxas_total, 0)) };
        })
      };
    }
  };
}

// ------------------------------------------------------------------ cliente
export function criarDemo() {
  const banco = new Banco();
  const rpcs = criarRPCs(banco);
  const ouvintes = new Set();
  const usuario = { id: DEMO_UID, email: localStorage.getItem('va_demo_email') || 'demo@assados.app' };
  const sessao = () => (localStorage.getItem('va_demo_sessao') === '1' ? { user: usuario, access_token: 'demo' } : null);
  const avisar = (ev, s) => ouvintes.forEach(cb => { try { cb(ev, s); } catch (e) { console.error(e); } });
  const espera = v => new Promise(r => setTimeout(() => r(v), ESPERA));
  return {
    demo: true,
    auth: {
      getSession: async () => ({ data: { session: sessao() }, error: null }),
      getUser: async () => ({ data: { user: sessao() ? usuario : null }, error: null }),
      onAuthStateChange(cb) { ouvintes.add(cb); setTimeout(() => cb('INITIAL_SESSION', sessao())); return { data: { subscription: { unsubscribe: () => ouvintes.delete(cb) } } }; },
      async signInWithPassword({ email, password }) {
        await espera();
        if (!email || !password) return { data: { session: null }, error: { message: 'Informe o e-mail e a senha.' } };
        localStorage.setItem('va_demo_sessao', '1'); localStorage.setItem('va_demo_email', email);
        usuario.email = email;
        const s = sessao(); avisar('SIGNED_IN', s);
        return { data: { session: s, user: usuario }, error: null };
      },
      async signOut() { localStorage.removeItem('va_demo_sessao'); avisar('SIGNED_OUT', null); return { error: null }; }
    },
    from: tabela => new Consulta(banco, tabela),
    async rpc(nome, args = {}) {
      await espera();
      const f = rpcs[nome];
      if (!f) return { data: null, error: { message: `Could not find the function public.${nome} (modo demo)` } };
      try { const data = f(args || {}, rpcs); banco.salvar(); return { data: JSON.parse(JSON.stringify(data ?? null)), error: null }; }
      catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
    },
    _banco: banco
  };
}
