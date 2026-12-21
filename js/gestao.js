/* gestao.js · utilitários compartilhados pelas telas de gestão (insumos, compras, fornecedores, produtos, despesas, resultados).

   UNIDADES_INSUMO                 → [['kg','Quilo (kg)'], …]   (check do banco: kg, g, un, l, ml, pct, cx)
   TIPOS_MOV                       → { compra: {rotulo, selo}, … } rótulos dos tipos de movimentos_estoque
   await categorias(ctx, tipo)     → categorias ativas do tipo ('insumo'|'produto'|'despesa') em [{valor, rotulo}]
   mesDe(iso) / inicioMes(iso) / fimMes(iso) / somarMeses(iso, n) / nomeMes(iso) ('dezembro de 2026') / mesCurto(iso) ('dez/26')
   seletorMes(valorISO, aoMudar)   → Element com ‹ mês › (o valor é o 1º dia do mês, 'AAAA-MM-01')
   linkWhats(telefone)             → 'https://wa.me/55…' ou '' se o número não servir
   erroHTML(e)                     → aviso de erro (string) com a mensagem amigável
   arredondar(v, final)            → mesma regra de arredondar_preco() do banco
   sugerido(custo, margem, cfg)    → mesmo cálculo de preco_sugerido() do banco (null se o divisor for ≤ 0)
   encargos(cfg)                   → { fixas, impostos, taxa, total } em pontos percentuais */
import { esc, ico } from './ui.js';
import { mensagemErro } from './sb.js';

export const UNIDADES_INSUMO = [['kg', 'Quilo (kg)'], ['g', 'Grama (g)'], ['un', 'Unidade (un)'], ['l', 'Litro (l)'], ['ml', 'Mililitro (ml)'], ['pct', 'Pacote (pct)'], ['cx', 'Caixa (cx)']];

export const TIPOS_MOV = {
  compra: { rotulo: 'Compra', selo: 'ok' },
  venda: { rotulo: 'Venda', selo: 'marca' },
  estorno: { rotulo: 'Desfeito', selo: '' },
  perda: { rotulo: 'Perda', selo: 'perigo' },
  ajuste: { rotulo: 'Correção de saldo', selo: 'alerta' },
  producao_consumo: { rotulo: 'Produção (antiga)', selo: 'info' },
  producao_entrada: { rotulo: 'Produção (antiga)', selo: 'info' }
};

export async function categorias(ctx, tipo) {
  const l = await ctx.q('categorias').select('id,nome,ativo').eq('tipo', tipo).order('ordem').order('nome');
  return l.filter(c => c.ativo).map(c => ({ valor: c.id, rotulo: c.nome }));
}

// ------------------------------------------------------------------ meses
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const p2 = n => String(n).padStart(2, '0');
export const mesDe = iso => String(iso).slice(0, 7);
export const inicioMes = iso => mesDe(iso) + '-01';
export function fimMes(iso) {
  const [a, m] = mesDe(iso).split('-').map(Number);
  return `${a}-${p2(m)}-${p2(new Date(a, m, 0).getDate())}`;
}
export function somarMeses(iso, n) {
  const [a, m] = mesDe(iso).split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-01`;
}
export function nomeMes(iso) { const [a, m] = mesDe(iso).split('-').map(Number); return `${MESES[m - 1]} de ${a}`; }
export function mesCurto(iso) { const [a, m] = mesDe(iso).split('-').map(Number); return `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`; }

export function seletorMes(valor, aoMudar) {
  const caixa = document.createElement('div');
  caixa.className = 'g-mes';
  caixa.setAttribute('role', 'group');
  caixa.setAttribute('aria-label', 'Mês');
  let atual = inicioMes(valor);
  const desenhar = () => {
    caixa.innerHTML = `<button type="button" class="btn sec btn-ic peq" data-d="-1" aria-label="Mês anterior" title="Mês anterior">${ico('esquerda', 'p')}</button>
      <label class="g-mes-rot"><span>${esc(nomeMes(atual))}</span><input type="month" value="${mesDe(atual)}" aria-label="Escolher o mês"></label>
      <button type="button" class="btn sec btn-ic peq" data-d="1" aria-label="Próximo mês" title="Próximo mês">${ico('direita', 'p')}</button>`;
    caixa.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => mudar(somarMeses(atual, +b.dataset.d))));
    caixa.querySelector('input').addEventListener('change', e => { if (e.target.value) mudar(e.target.value + '-01'); });
  };
  const mudar = v => { atual = v; desenhar(); aoMudar(v); };
  desenhar();
  return caixa;
}

// ------------------------------------------------------------------ diversos
export function linkWhats(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 10 || d.length === 11) d = '55' + d;
  else if (!(d.startsWith('55') && (d.length === 12 || d.length === 13))) return '';
  return 'https://wa.me/' + d;
}

export const erroHTML = e => `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`;

export function arredondar(v, final) {
  if (v === null || v === undefined || !Number.isFinite(+v)) return null;
  const r = Math.round(+v * 100) / 100;
  const f = +final || 0;
  if (f <= 0 || f >= 1) return r;
  const base = Math.floor(r);
  return Math.round((base + f >= r ? base + f : base + 1 + f) * 100) / 100;
}

export function encargos(cfg = {}) {
  const fixas = +(cfg.despesas_fixas_pct ?? 15), impostos = +(cfg.impostos_pct ?? 0), taxa = +(cfg.taxa_media_pct ?? 2);
  return { fixas, impostos, taxa, total: fixas + impostos + taxa };
}

export function sugerido(custo, margem, cfg = {}) {
  const div = 1 - (encargos(cfg).total + (+(margem ?? cfg.margem_padrao_pct ?? 20))) / 100;
  if (custo === null || custo === undefined || div <= 0) return null;
  return arredondar(+custo / div, cfg.arredondamento ?? 0.9);
}

// custo unitário: até 4 casas quando é pequeno (ex.: R$ 0,0320 por grama), senão 2
const fCusto = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
export function brlU(v) {
  if (v === null || v === undefined || v === '' || !Number.isFinite(+v)) return '—';
  const n = +v;
  return (Math.abs(n) < 10 ? fCusto.format(n) : fCusto.format(Math.round(n * 100) / 100)).replace(/\u00a0/g, ' ');
}

// casas decimais de exibição para uma unidade de insumo/produto
export const casasUn = u => (u === 'kg' || u === 'l' ? 3 : 0);

// ------------------------------------------------------------------ preço do produto
/* margemReal(preco, custo, cfg)  → % do preço que sobra de lucro depois de custo, fixas, impostos e taxa (null sem preço)
   precoBruto(custo, margem, cfg) → preço exato que dá a margem (sem arredondar; null se o divisor for ≤ 0)
   opcoesPreco(custo, margem, cfg) → [{ rotulo, valor }] arredondados para cima: final ,90, final ,99 e inteiro (sem repetir) */
export function margemReal(preco, custo, cfg = {}) {
  if (!(+preco > 0)) return null;
  return (+preco - (+custo || 0) - +preco * encargos(cfg).total / 100) / +preco * 100;
}
export function precoBruto(custo, margem, cfg = {}) {
  const div = 1 - (encargos(cfg).total + (+(margem ?? cfg.margem_padrao_pct ?? 20))) / 100;
  if (!(+custo > 0) || div <= 0) return null;
  return +custo / div;
}
export function opcoesPreco(custo, margem, cfg = {}) {
  const bruto = precoBruto(custo, margem, cfg);
  if (bruto === null) return [];
  const lista = [
    { rotulo: 'Final ,90', valor: arredondar(bruto, 0.9) },
    { rotulo: 'Final ,99', valor: arredondar(bruto, 0.99) },
    { rotulo: 'Valor inteiro', valor: Math.ceil(Math.round(bruto * 100) / 100) }
  ];
  const vistos = new Set();
  return lista.filter(o => (vistos.has(o.valor) ? false : vistos.add(o.valor))).sort((a, b) => a.valor - b.valor);
}
