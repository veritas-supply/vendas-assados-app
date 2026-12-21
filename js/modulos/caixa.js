/* Caixa: abrir (troco inicial), resumo do caixa aberto, sangria/suprimento, fechar (contado × esperado) e histórico. */
import { $, $$, h, esc, ico, brl, num, hora, dataHora, data, paraNumero, toast, modal, kpi, vazio, carregando, ocupado, tabela } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { ICONE_FORMA } from '../operacao.js';

export const titulo = 'Caixa';

const r2 = n => Math.round((+n || 0) * 100) / 100;

/* Lista de definição do resumo (usada no caixa aberto e no histórico). */
function htmlResumo(r) {
  const linha = (rot, v, sinal = '', cls = '') => `<dt>${rot}</dt><dd class="${cls}">${sinal}${brl(v)}</dd>`;
  return `<dl class="lista-def resumo-din">
    ${linha('Troco inicial', r.valor_abertura)}
    ${linha('Vendas em dinheiro', r.dinheiro_vendas, '+ ', 'ok-t')}
    ${+r.sinais_dinheiro ? linha('Sinais de encomenda em dinheiro', r.sinais_dinheiro, '+ ', 'ok-t') : ''}
    ${+r.suprimentos ? linha('Suprimentos', r.suprimentos, '+ ', 'ok-t') : ''}
    ${+r.sangrias ? linha('Sangrias', r.sangrias, '− ', 'perigo-t') : ''}
    ${+r.compras_caixa ? linha('Compras pagas do caixa', r.compras_caixa, '− ', 'perigo-t') : ''}
    ${+r.despesas_caixa ? linha('Despesas pagas do caixa', r.despesas_caixa, '− ', 'perigo-t') : ''}
    <dt class="total">Dinheiro esperado na gaveta</dt><dd class="total">${brl(r.esperado_dinheiro)}</dd>
  </dl>`;
}
function htmlFormas(r) {
  const fs = r.por_forma || [];
  if (!fs.length) return `<p class="nota">Nenhuma venda neste caixa.</p>`;
  const tot = fs.reduce((a, f) => a + +f.valor, 0) || 1;
  return `<ul class="formas-lista">${fs.map(f => `<li><span class="forma-ic">${ico(ICONE_FORMA[f.tipo] || 'recibo', 'p')}</span>
    <span class="cresce"><b>${esc(f.forma_nome)}</b><small>${f.qtd} pagamento${f.qtd > 1 ? 's' : ''}</small><span class="barrinha"><i style="width:${(+f.valor / tot * 100).toFixed(1)}%"></i></span></span>
    <b>${brl(f.valor)}</b></li>`).join('')}</ul>`;
}
function htmlDiferenca(dif) {
  const d = r2(dif);
  if (Math.abs(d) < 0.005) return `<div class="dif ok">${ico('ok')}<span>Bateu certinho</span><b>${brl(0)}</b></div>`;
  return d > 0 ? `<div class="dif ok">${ico('sobe')}<span>Sobrou</span><b>+${brl(d)}</b></div>` : `<div class="dif perigo">${ico('desce')}<span>Faltou</span><b>−${brl(-d)}</b></div>`;
}

export async function render(el, ctx) {
  el.innerHTML = `<div id="cx-atual">${carregando('Carregando o caixa…')}</div>
    <section class="cartao justo mt-3"><div class="cartao-topo"><div><h2>Histórico</h2><p class="sub">Últimos 15 caixas. Toque para ver o resumo.</p></div></div><div id="cx-hist"></div></section>`;

  async function carregar() {
    let r;
    try { r = await ctx.rpc('resumo_caixa', {}); }
    catch (e) { $('#cx-atual', el).innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; return; }
    if (!r) desenharFechado(); else await desenharAberto(r);
    historico();
  }

  // ---------------------------------------------------------------- fechado
  function desenharFechado() {
    const alvo = $('#cx-atual', el);
    alvo.innerHTML = `<section class="cartao abrir-caixa">
      <span class="vazio-ic">${ico('caixa', 'g')}</span>
      <h2>Caixa fechado</h2>
      <p class="sub">Conte o dinheiro que está na gaveta para começar o dia.</p>
      <form id="cx-abrir" class="coluna" novalidate>
        <div class="campo"><label for="cx-valor">Troco inicial</label>
          <div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input id="cx-valor" class="num entrada-grande" inputmode="decimal" value="100,00" autocomplete="off"></div></div>
        <div class="valores-rapidos centro-flex">${[0, 50, 100, 150, 200].map(v => `<button type="button" data-v="${v}">${brl(v).replace(',00', '')}</button>`).join('')}</div>
        <button class="btn grande bloco" type="submit">${ico('ok')}Abrir caixa</button>
      </form></section>`;
    const inp = $('#cx-valor', alvo);
    alvo.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { inp.value = num(+b.dataset.v, 2); inp.focus(); } });
    $('#cx-abrir', alvo).addEventListener('submit', async e => {
      e.preventDefault();
      const v = paraNumero(inp.value) ?? 0;
      if (v < 0) { toast('O valor não pode ser negativo.', 'erro'); return; }
      try { await ocupado($('button[type=submit]', alvo), ctx.rpc('abrir_caixa', { p_valor: v })); toast(`Caixa aberto com ${brl(v)} de troco.`); carregar(); }
      catch (err) { toast(mensagemErro(err), 'erro'); }
    });
    setTimeout(() => { if (!ctx.ehCelular()) { inp.focus(); inp.select(); } }, 50);
  }

  // ---------------------------------------------------------------- aberto
  async function desenharAberto(r) {
    let movs = [];
    try { movs = await ctx.q('movimentos_caixa').select('*').eq('caixa_id', r.caixa_id).order('data_hora', { ascending: false }); } catch { /* segue sem a lista */ }
    const alvo = $('#cx-atual', el);
    alvo.innerHTML = `<div class="pg-cab"><div><p class="pg-sub">${selo('Aberto')} desde ${esc(dataHora(r.aberto_em))} · caixa nº ${r.caixa_id}</p></div>
        <div class="pg-acoes">
          <button class="btn sec" type="button" data-mov="sangria">${ico('desce', 'p')}Sangria</button>
          <button class="btn sec" type="button" data-mov="suprimento">${ico('sobe', 'p')}Suprimento</button>
          <button class="btn" type="button" data-fechar>${ico('caixa', 'p')}Fechar caixa</button></div></div>
      <div class="kpis">
        ${kpi({ rotulo: 'Dinheiro esperado', valor: brl(r.esperado_dinheiro), sub: 'na gaveta agora', destaque: true })}
        ${kpi({ rotulo: 'Vendas no caixa', valor: brl(r.vendas_total), sub: `${num(r.vendas_qtd)} venda${+r.vendas_qtd === 1 ? '' : 's'}`, href: '#/vendas' })}
        ${kpi({ rotulo: 'Em dinheiro', valor: brl(r.dinheiro_vendas), sub: 'vendas pagas em espécie' })}
        ${kpi({ rotulo: 'Pix a confirmar', valor: brl(r.pix_pendente), sub: +r.pix_pendente ? 'confira no banco' : 'tudo confirmado', href: '#/vendas?status=pendente' })}
      </div>
      <div class="grade">
        <section class="cartao c6"><div class="cartao-topo"><div><h2>Dinheiro na gaveta</h2><p class="sub">Como o esperado é calculado</p></div></div>${htmlResumo(r)}</section>
        <div class="c6 pilha">
          <section class="cartao"><div class="cartao-topo"><div><h2>Vendas por forma</h2></div></div>${htmlFormas(r)}</section>
          <section class="cartao"><div class="cartao-topo"><div><h2>Sangrias e suprimentos</h2></div></div>
            ${movs.length ? `<ul class="movs">${movs.map(m => `<li><span class="mov-ic ${m.tipo}">${ico(m.tipo === 'sangria' ? 'desce' : 'sobe', 'p')}</span>
              <span class="cresce"><b>${m.tipo === 'sangria' ? 'Sangria' : 'Suprimento'}</b><small>${hora(m.data_hora)}${m.motivo ? ` · ${esc(m.motivo)}` : ''}</small></span>
              <b class="${m.tipo === 'sangria' ? 'perigo-t' : 'ok-t'}">${m.tipo === 'sangria' ? '−' : '+'}${brl(m.valor)}</b></li>`).join('')}</ul>`
              : '<p class="nota">Nenhum movimento. Use Sangria para tirar dinheiro da gaveta e Suprimento para colocar troco.</p>'}
          </section>
        </div>
      </div>`;
    alvo.onclick = e => {
      const m = e.target.closest('[data-mov]'); if (m) return movimentar(m.dataset.mov);
      if (e.target.closest('[data-fechar]')) fechar(r);
    };
  }
  const selo = t => `<span class="selo ok">${esc(t)}</span>`;

  async function movimentar(tipo) {
    const corpo = h('form', { class: 'coluna', novalidate: true, autocomplete: 'off', id: 'cx-mov' });
    corpo.innerHTML = `<p class="nota">${tipo === 'sangria' ? 'Dinheiro que sai da gaveta (ex.: levar ao banco, pagar algo).' : 'Dinheiro que entra na gaveta (ex.: reforço de troco).'}</p>
      <div class="campo"><label for="mv-v">Valor</label><div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input id="mv-v" class="num entrada-grande" inputmode="decimal" autofocus></div></div>
      <div class="campo"><label for="mv-m">Motivo</label><input id="mv-m" class="entrada" maxlength="120" placeholder="${tipo === 'sangria' ? 'Ex.: depósito no banco' : 'Ex.: troco extra'}"></div>`;
    corpo.addEventListener('submit', e => { e.preventDefault(); corpo.closest('dialog')?.querySelector('.dlg-acoes .btn:last-child')?.click(); });
    const r = await modal({ titulo: tipo === 'sangria' ? 'Sangria' : 'Suprimento', largura: 'estreito', corpo,
      acoes: [{ rotulo: 'Cancelar', valor: null, tipo: 'sec' }, { rotulo: tipo === 'sangria' ? 'Registrar sangria' : 'Registrar suprimento', tipo: 'primario', aoClicar: async () => {
        const v = paraNumero($('#mv-v', corpo).value);
        if (!(v > 0)) { toast('Informe o valor.', 'erro'); $('#mv-v', corpo).focus(); return false; }
        try { await ctx.rpc('movimentar_caixa', { p: { tipo, valor: r2(v), motivo: $('#mv-m', corpo).value.trim() || null } }); }
        catch (e) { toast(mensagemErro(e), 'erro'); return false; }
        return v;
      } }] });
    if (r) { toast(`${tipo === 'sangria' ? 'Sangria' : 'Suprimento'} de ${brl(r)} ${tipo === 'sangria' ? 'registrada' : 'registrado'}.`); carregar(); }
  }

  async function fechar(r) {
    const corpo = h('form', { class: 'coluna', novalidate: true, autocomplete: 'off' });
    corpo.innerHTML = `<dl class="lista-def"><dt>Dinheiro esperado</dt><dd>${brl(r.esperado_dinheiro)}</dd></dl>
      <div class="campo"><label for="fc-v">Dinheiro contado na gaveta</label><div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input id="fc-v" class="num entrada-grande" inputmode="decimal" autofocus></div></div>
      <div id="fc-dif"></div>
      <div class="campo"><label for="fc-o">Observação <span class="mudo">(opcional)</span></label><input id="fc-o" class="entrada" maxlength="200" placeholder="Ex.: troco dado a mais"></div>
      ${+r.pix_pendente ? `<div class="aviso alerta">${ico('alerta', 'p')}<span>Há ${brl(r.pix_pendente)} em Pix a confirmar neste caixa.</span></div>` : ''}`;
    const inp = $('#fc-v', corpo), dif = $('#fc-dif', corpo);
    inp.addEventListener('input', () => { const v = paraNumero(inp.value); dif.innerHTML = v === null ? '' : htmlDiferenca(v - r.esperado_dinheiro); });
    corpo.addEventListener('submit', e => { e.preventDefault(); corpo.closest('dialog')?.querySelector('.dlg-acoes .btn:last-child')?.click(); });
    const res = await modal({ titulo: 'Fechar caixa', sub: `Aberto ${dataHora(r.aberto_em)}`, largura: 'estreito', corpo,
      acoes: [{ rotulo: 'Voltar', valor: null, tipo: 'sec' }, { rotulo: 'Fechar caixa', tipo: 'primario', aoClicar: async () => {
        const v = paraNumero(inp.value);
        if (v === null || v < 0) { toast('Informe quanto dinheiro foi contado.', 'erro'); inp.focus(); return false; }
        try { return await ctx.rpc('fechar_caixa', { p_contado: r2(v), p_observacao: $('#fc-o', corpo).value.trim() || null }); }
        catch (e) { toast(mensagemErro(e), 'erro'); return false; }
      } }] });
    if (!res) return;
    toast('Caixa fechado.');
    await carregar();
    verCaixa(res.caixa_id, res);
  }

  // ---------------------------------------------------------------- histórico
  async function historico() {
    const alvo = $('#cx-hist', el);
    alvo.innerHTML = carregando();
    try {
      const cs = await ctx.q('caixas').select('*').order('aberto_em', { ascending: false }).limit(15);
      alvo.replaceChildren(tabela([
        { titulo: 'Abertura', principal: true, render: c => `<b>${esc(data(c.aberto_em))}</b><small>${hora(c.aberto_em)}${c.fechado_em ? ` até ${hora(c.fechado_em)}` : ''}</small>` },
        { titulo: 'Troco inicial', alinhar: 'dir', render: c => brl(c.valor_abertura) },
        { titulo: 'Esperado', alinhar: 'dir', render: c => c.fechado_em ? brl(c.esperado_dinheiro) : '<span class="mudo">—</span>' },
        { titulo: 'Contado', alinhar: 'dir', render: c => c.fechado_em ? brl(c.contado_dinheiro) : '<span class="mudo">—</span>' },
        { titulo: 'Diferença', alinhar: 'dir', render: c => !c.fechado_em ? '<span class="selo ok">Aberto</span>'
          : Math.abs(+c.diferenca) < 0.005 ? '<span class="mudo">0,00</span>' : `<b class="${+c.diferenca > 0 ? 'ok-t' : 'perigo-t'}">${+c.diferenca > 0 ? '+' : '−'}${brl(Math.abs(+c.diferenca))}</b>` }
      ], cs, { vazio: 'Nenhum caixa ainda.', aoClicar: c => verCaixa(c.id) }));
    } catch (e) { alvo.innerHTML = `<div class="aviso perigo" style="margin:0 24px 20px">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; }
  }

  async function verCaixa(id, pronto) {
    let r = pronto, c;
    try {
      [r, c] = await Promise.all([pronto ? Promise.resolve(pronto) : ctx.rpc('resumo_caixa', { p_caixa_id: id }), ctx.q('caixas').select('*').eq('id', id).single()]);
    } catch (e) { toast(mensagemErro(e), 'erro'); return; }
    const corpo = `${c.fechado_em ? htmlDiferenca(c.diferenca) : '<div class="aviso info">' + ico('info', 'p') + '<span>Caixa ainda aberto.</span></div>'}
      <div class="grade mt-2"><div class="c6">${htmlResumo(r)}
        ${c.fechado_em ? `<dl class="lista-def"><dt>Contado</dt><dd>${brl(c.contado_dinheiro)}</dd></dl>` : ''}</div>
        <div class="c6"><h3 class="mb-1">Vendas por forma · ${brl(r.vendas_total)}</h3>${htmlFormas(r)}
        ${c.observacao ? `<p class="nota mt-2"><b>Obs.:</b> ${esc(c.observacao)}</p>` : ''}</div></div>`;
    await modal({ titulo: `Caixa nº ${c.id} · ${data(c.aberto_em)}`, sub: `${hora(c.aberto_em)}${c.fechado_em ? ` até ${dataHora(c.fechado_em)}` : ' · aberto'}`, largura: 'largo', corpo, acoes: [{ rotulo: 'Fechar', valor: null, tipo: 'primario' }] });
  }

  await carregar();
}
