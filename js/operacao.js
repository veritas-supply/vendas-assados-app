/* operacao.js · peças compartilhadas pelas telas de operação (painel, vender, vendas, encomendas, produção, caixa).

   teclado({ titulo, sub, modo: 'kg'|'un'|'brl', inicial, preco, confirmar }) → Promise<number|null>
     Teclado numérico em modal (vírgula decimal). modo 'kg' com `preco` mostra a troca Peso ⇄ Valor (R$):
     digitando o valor, o peso é calculado. Aceita o teclado físico (números, vírgula, ⌫, Enter).
   pedirDinheiro({ titulo, sub, inicial, rapidos, confirmar, aviso }) → Promise<number|null>  (atalho: teclado modo brl)
   mostrarPix(ctx, { valor, vendaId, txid }) → Promise<'recebido'|'depois'>  QR + copia e cola + "Recebido"
   pixConfigurado(cfg) → bool
   abrirCaixaFluxo(ctx) → Promise<bool>  pergunta o troco inicial e chama abrir_caixa
   seloVenda(status) → HTML do selo (paga / Pix pendente / cancelada)
   seloEncomenda(status) → HTML do selo
   linkWhats(tel, texto?) → 'https://wa.me/55…' ou ''
   limitesDia('AAAA-MM-DD') → { ini, fim } em ISO UTC (dia de São Paulo)
   formasAtivas(ctx) → formas_pagamento ativas em ordem
   ICONE_FORMA[tipo] → nome do ícone */
import { $, $$, h, esc, ico, selo, brl, qtd, num, paraNumero, toast, modal, ocupado } from './ui.js';
import { brcode, qrSvg } from './pix.js';
import { mensagemErro } from './sb.js';

export const ICONE_FORMA = { dinheiro: 'dinheiro', pix: 'pix', cartao: 'cartao', outro: 'recibo' };

export function limitesDia(dia) {
  const ini = new Date(`${dia}T00:00:00-03:00`);
  const fim = new Date(ini.getTime() + 864e5);
  return { ini: ini.toISOString(), fim: fim.toISOString() };
}

export function seloVenda(status) {
  if (status === 'paga') return selo('Paga', 'ok');
  if (status === 'pendente') return selo('Pix pendente', 'alerta');
  if (status === 'cancelada') return selo('Cancelada', 'perigo');
  return selo(status || '—');
}
export function seloEncomenda(status) {
  return ({ aberta: selo('Aberta', 'info'), pronta: selo('Pronta', 'ok'), entregue: selo('Entregue', 'sem-ponto'), cancelada: selo('Cancelada', 'perigo') })[status] || selo(status);
}

export function linkWhats(tel, texto = '') {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length <= 11) d = '55' + d.replace(/^0+/, '');
  return `https://wa.me/${d}${texto ? '?text=' + encodeURIComponent(texto) : ''}`;
}

export async function formasAtivas(ctx) {
  return ctx.q('formas_pagamento').select('*').eq('ativo', true).order('ordem').order('nome');
}

export const pixConfigurado = cfg => !!(cfg?.pix_chave && cfg?.pix_nome && cfg?.pix_cidade);

// ------------------------------------------------------------------ teclado numérico
const casasModo = { kg: 3, brl: 2, un: 0 };
const fmtTexto = (n, casas) => (n === null || n === undefined || !Number.isFinite(+n) || +n === 0 ? '' :
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas, useGrouping: false }).format(+n));

export function teclado({ titulo = 'Quantidade', sub = '', modo = 'un', inicial = null, preco = null, confirmarTexto = 'Confirmar', minimo = 0, permitirZero = false } = {}) {
  let entrada = modo; // 'kg' | 'brl' (valor) | 'un'
  let texto = fmtTexto(inicial, casasModo[modo]);
  let novo = true; // o próximo dígito substitui o valor inicial
  const comValor = modo === 'kg' && preco > 0;

  const corpo = h('div', { class: 'teclado' });
  corpo.innerHTML = `${comValor ? `<div class="seg teclado-modo" role="group" aria-label="Digitar por">
      <button type="button" data-m="kg" aria-pressed="true">Peso (kg)</button><button type="button" data-m="brl" aria-pressed="false">Valor (R$)</button></div>` : ''}
    <output class="teclado-visor" aria-live="polite"></output>
    <div class="teclado-info"></div>
    <div class="teclado-teclas">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-t="${n}">${n}</button>`).join('')}
      <button type="button" data-t=","${modo === 'un' ? ' disabled' : ''} aria-label="Vírgula">,</button><button type="button" data-t="0">0</button>
      <button type="button" class="apagar" data-t="apagar" aria-label="Apagar">⌫</button></div>`;
  const visor = $('.teclado-visor', corpo), info = $('.teclado-info', corpo);

  const valorDigitado = () => paraNumero(texto) ?? 0;
  const resultado = () => {
    const v = valorDigitado();
    if (entrada === 'brl' && modo === 'kg') return Math.round(v / preco * 1000) / 1000;
    return v;
  };
  const desenhar = () => {
    const cas = casasModo[entrada];
    const mostra = texto || '0';
    visor.innerHTML = entrada === 'brl' ? `<span class="pre">R$</span>${esc(mostra)}`
      : `${esc(mostra)}<small>${entrada === 'kg' ? 'kg' : 'un'}</small>`;
    visor.classList.toggle('vazio', !texto);
    if (modo === 'kg' && preco > 0) {
      const peso = resultado();
      info.innerHTML = entrada === 'kg'
        ? `<span>${brl(preco)}/kg</span><span>Valor <b>${brl(Math.round(peso * preco * 100) / 100)}</b></span>`
        : `<span>${brl(preco)}/kg</span><span>Peso <b>${qtd(peso, 'kg')}</b></span>`;
    } else if (modo === 'un' && preco > 0) {
      info.innerHTML = `<span>${brl(preco)}/un</span><span>Valor <b>${brl(valorDigitado() * preco)}</b></span>`;
    } else info.innerHTML = '';
    void cas;
  };
  const tecla = t => {
    const cas = casasModo[entrada];
    if (novo && t !== 'apagar') { texto = ''; }
    novo = false;
    if (t === 'apagar') { texto = texto.slice(0, -1); }
    else if (t === ',') { if (cas > 0 && !texto.includes(',')) texto = (texto || '0') + ','; }
    else {
      const [int, dec] = texto.split(',');
      if (dec !== undefined && dec.length >= cas) return;
      if (dec === undefined && int.replace(/^0+/, '').length >= 7) return;
      texto = (texto === '0' ? '' : texto) + t;
    }
    desenhar();
  };
  corpo.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.t) tecla(b.dataset.t);
    if (b.dataset.m && b.dataset.m !== entrada) {
      const atual = resultado();
      entrada = b.dataset.m;
      $$('[data-m]', corpo).forEach(x => x.setAttribute('aria-pressed', x.dataset.m === entrada));
      texto = entrada === 'brl' ? fmtTexto(Math.round(atual * preco * 100) / 100, 2) : fmtTexto(atual, 3);
      novo = true;
      desenhar();
    }
  });
  desenhar();

  return modal({
    titulo, sub, largura: 'estreito', corpo,
    acoes: [{ rotulo: 'Cancelar', valor: null, tipo: 'sec' }, {
      rotulo: confirmarTexto, tipo: 'primario',
      aoClicar: () => {
        const v = resultado();
        if (!(v > minimo) && !(permitirZero && v === 0)) { toast(modo === 'brl' ? 'Informe o valor.' : 'Informe a quantidade.', 'erro'); return false; }
        return v;
      }
    }],
    aoAbrir: ({ dlg }) => {
      $('.dlg-acoes .btn:last-child', dlg).focus();
      dlg.addEventListener('keydown', e => {
        if (e.target.closest('input,textarea,select')) return;
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); tecla(e.key); flash(e.key); }
        else if (e.key === ',' || e.key === '.') { e.preventDefault(); tecla(','); flash(','); }
        else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); tecla('apagar'); flash('apagar'); }
        else if (e.key === 'Enter') { e.preventDefault(); $('.dlg-acoes .btn:last-child', dlg).click(); }
      });
      const flash = t => { const b = $(`[data-t="${t}"]`, corpo); if (!b) return; b.classList.add('apertada'); setTimeout(() => b.classList.remove('apertada'), 120); };
    }
  });
}

export function pedirDinheiro({ titulo = 'Valor', sub = '', inicial = null, confirmarTexto = 'Confirmar', permitirZero = false } = {}) {
  return teclado({ titulo, sub, modo: 'brl', inicial, confirmarTexto, permitirZero });
}

// ------------------------------------------------------------------ Pix
export function novoTxid() { return 'VA' + Date.now().toString(36).toUpperCase(); }

export function mostrarPix(ctx, { valor, vendaId, txid = novoTxid(), titulo = 'Receber por Pix' }) {
  const cfg = ctx.config || {};
  let corpo;
  if (pixConfigurado(cfg)) {
    let codigo = '';
    try { codigo = brcode({ chave: cfg.pix_chave, nome: cfg.pix_nome, cidade: cfg.pix_cidade, valor, txid }); } catch (e) { codigo = ''; corpo = `<div class="aviso perigo">${ico('alerta')}<span>${esc(e.message)}</span></div>`; }
    if (codigo) corpo = `<div class="pix-caixa">
        <div class="pix-qr">${qrSvg(codigo)}</div>
        <div class="pix-valor">${brl(valor)}</div>
        <p class="nota">${vendaId ? `Venda nº ${vendaId} · ` : ''}${esc(cfg.pix_nome)}</p>
        <div class="pix-copia">${esc(codigo)}</div>
        <button class="btn sec bloco" type="button" data-copiar>${ico('copiar', 'p')}Copiar código</button>
        <p class="nota">Confira no aplicativo do banco e toque em <b>Recebido</b>. Se for pagar depois, a venda fica como Pix pendente.</p></div>`;
    corpo = h('div', { html: corpo });
    $('[data-copiar]', corpo)?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(codigo); toast('Código Pix copiado.'); }
      catch { toast('Não foi possível copiar. Selecione o texto.', 'erro'); }
    });
  } else {
    corpo = `<div class="pix-caixa"><div class="pix-valor">${brl(valor)}</div>
      <div class="aviso alerta">${ico('alerta')}<span>O Pix ainda não está configurado, então não dá para gerar o QR Code. Cadastre a chave em
      <a class="link" href="#/configuracoes?aba=pix">Configurações › Pix</a>. Você pode receber pela chave mesmo assim e confirmar aqui.</span></div></div>`;
  }
  return modal({
    titulo, sub: vendaId ? 'Venda registrada como Pix pendente.' : '', largura: 'estreito', corpo,
    acoes: [
      { rotulo: 'Depois', valor: 'depois', tipo: 'sec' },
      { rotulo: 'Recebido', tipo: 'primario', aoClicar: async () => {
        if (vendaId) await ctx.rpc('confirmar_pix', { p_venda_id: vendaId });
        return 'recebido';
      } }
    ]
  }).then(r => r || 'depois');
}

// ------------------------------------------------------------------ caixa
export async function abrirCaixaFluxo(ctx) {
  const v = await teclado({ titulo: 'Abrir caixa', sub: 'Quanto há de troco na gaveta agora?', modo: 'brl', inicial: 100, confirmarTexto: 'Abrir caixa', permitirZero: true });
  if (v === null) return false;
  try {
    await ctx.rpc('abrir_caixa', { p_valor: v });
    toast(`Caixa aberto com ${brl(v)} de troco.`);
    return true;
  } catch (e) { toast(mensagemErro(e), 'erro'); return false; }
}

export { num, ocupado };
