/* Vendas do dia: lista por data, totais por forma, filtros, detalhes, confirmar Pix e cancelar venda. */
import { $, $$, h, esc, ico, brl, qtd, num, hora, data, dataHora, hojeISO, somarDias, diaSemana, toast, modal, formulario, vazio, carregando, ocupado, tabela } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { limitesDia, seloVenda, mostrarPix, ICONE_FORMA } from '../operacao.js';

export const titulo = 'Vendas do dia';

export async function render(el, ctx) {
  let dia = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.get('dia') || '') ? ctx.query.get('dia') : hojeISO();
  let filtroForma = '', filtroStatus = ctx.query.get('status') || '';
  let vendas = [], totais = [];

  el.innerHTML = `<div class="pg-cab vendas-cab">
      <div class="seletor-dia">
        <button class="btn sec btn-ic" type="button" data-dia="-1" aria-label="Dia anterior">${ico('esquerda')}</button>
        <label class="seletor-dia-campo"><span class="sr">Data</span><input class="entrada" type="date" id="v-dia"></label>
        <button class="btn sec btn-ic" type="button" data-dia="1" aria-label="Próximo dia">${ico('direita')}</button>
        <button class="btn fantasma peq" type="button" data-hoje>Hoje</button>
      </div>
      <div class="pg-acoes"><a class="btn" href="#/vender">${ico('mais', 'p')}Nova venda</a></div>
    </div>
    <div id="v-pendentes"></div>
    <div id="v-totais" class="totais-forma"></div>
    <section class="cartao justo">
      <div class="cartao-topo"><div><h2 id="v-titulo">Vendas</h2><p class="sub" id="v-sub"></p></div>
        <div class="cartao-acoes filtros-venda">
          <select class="entrada" id="v-forma" aria-label="Filtrar por forma"><option value="">Todas as formas</option></select>
          <div class="seg" role="group" aria-label="Status">
            <button type="button" data-st="">Todas</button><button type="button" data-st="paga">Pagas</button>
            <button type="button" data-st="pendente">Pix pendente</button><button type="button" data-st="cancelada">Canceladas</button></div>
        </div></div>
      <div id="v-lista"></div>
    </section>`;
  const inpDia = $('#v-dia', el);

  function marcarFiltros() { $$('[data-st]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.st === filtroStatus)); }
  marcarFiltros();

  el.addEventListener('click', e => {
    const b = e.target.closest('[data-dia],[data-hoje],[data-st]'); if (!b) return;
    if (b.dataset.st !== undefined) { filtroStatus = b.dataset.st; marcarFiltros(); desenharLista(); return; }
    dia = b.dataset.hoje !== undefined ? hojeISO() : somarDias(dia, +b.dataset.dia);
    carregar();
  });
  inpDia.addEventListener('change', () => { if (inpDia.value) { dia = inpDia.value; carregar(); } });
  $('#v-forma', el).addEventListener('change', e => { filtroForma = e.target.value; desenharLista(); });

  async function carregar() {
    inpDia.value = dia;
    history.replaceState(null, '', `#/vendas?dia=${dia}${filtroStatus ? `&status=${filtroStatus}` : ''}`);
    $('#v-titulo', el).textContent = dia === hojeISO() ? 'Vendas de hoje' : `Vendas de ${diaSemana(dia)} ${data(dia)}`;
    $('#v-lista', el).innerHTML = carregando('Carregando vendas…');
    const { ini, fim } = limitesDia(dia);
    try {
      const [vs, tt, pend] = await Promise.all([
        ctx.q('vendas').select('*, itens_venda(*), pagamentos(*)').gte('data_hora', ini).lt('data_hora', fim).order('data_hora', { ascending: false }),
        ctx.rpc('pagamentos_periodo', { p_inicio: dia, p_fim: dia }),
        ctx.q('vendas').select('*, pagamentos(*)').eq('status', 'pendente').order('data_hora', { ascending: false }).limit(50)
      ]);
      vendas = vs; totais = tt || [];
      desenharPendentes(pend);
      desenharTotais();
      const sel = $('#v-forma', el);
      const nomes = [...new Set(vendas.flatMap(v => (v.pagamentos || []).map(p => p.forma_nome)))].sort();
      sel.innerHTML = '<option value="">Todas as formas</option>' + nomes.map(n => `<option${n === filtroForma ? ' selected' : ''}>${esc(n)}</option>`).join('');
      if (filtroForma && !nomes.includes(filtroForma)) filtroForma = '';
      desenharLista();
    } catch (e) {
      $('#v-lista', el).innerHTML = `<div class="aviso perigo" style="margin:0 24px 20px">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`;
    }
  }

  function desenharPendentes(pend) {
    const alvo = $('#v-pendentes', el);
    if (!pend.length) { alvo.innerHTML = ''; return; }
    const soma = pend.reduce((a, v) => a + (v.pagamentos || []).filter(p => p.tipo === 'pix' && !p.confirmado).reduce((b, p) => b + +p.valor, 0), 0);
    alvo.innerHTML = `<section class="cartao pendentes">
      <div class="cartao-topo"><div><h2>${ico('pix')} Pix a confirmar</h2><p class="sub">${pend.length} venda${pend.length > 1 ? 's' : ''} · ${brl(soma)}. Confira no aplicativo do banco antes de confirmar.</p></div></div>
      <ul class="pend-lista">${pend.map(v => {
        const valor = (v.pagamentos || []).filter(p => p.tipo === 'pix' && !p.confirmado).reduce((b, p) => b + +p.valor, 0);
        return `<li data-id="${v.id}"><button type="button" class="pend-info" data-ver="${v.id}"><b>Nº ${v.id}</b><span>${hojeISO(new Date(v.data_hora)) === hojeISO() ? hora(v.data_hora) : dataHora(v.data_hora)}${v.cliente ? ` · ${esc(v.cliente)}` : ''}</span></button>
          <b class="pend-valor">${brl(valor)}</b>
          <button type="button" class="btn peq sec" data-qr="${v.id}" data-valor="${valor}" aria-label="Mostrar QR da venda ${v.id}">${ico('qr', 'p')}</button>
          <button type="button" class="btn peq" data-confirmar="${v.id}">${ico('ok', 'p')}Recebido</button></li>`;
      }).join('')}</ul></section>`;
    alvo.onclick = async e => {
      const c = e.target.closest('[data-confirmar]');
      if (c) {
        try { await ocupado(c, ctx.rpc('confirmar_pix', { p_venda_id: +c.dataset.confirmar })); toast(`Pix da venda nº ${c.dataset.confirmar} confirmado.`); carregar(); }
        catch (err) { toast(mensagemErro(err), 'erro'); }
        return;
      }
      const q = e.target.closest('[data-qr]');
      if (q) { const r = await mostrarPix(ctx, { valor: +q.dataset.valor, vendaId: +q.dataset.qr, titulo: `Pix da venda nº ${q.dataset.qr}` }); if (r === 'recebido') { toast('Pix confirmado.'); carregar(); } return; }
      const v = e.target.closest('[data-ver]');
      if (v) detalhes(+v.dataset.ver);
    };
  }

  function desenharTotais() {
    const validas = vendas.filter(v => v.status !== 'cancelada');
    const geral = validas.reduce((a, v) => a + +v.total, 0);
    const canc = vendas.filter(v => v.status === 'cancelada');
    $('#v-totais', el).innerHTML = `<div class="tf tf-geral"><span>Total do dia</span><b>${brl(geral)}</b><small>${validas.length} venda${validas.length === 1 ? '' : 's'}${validas.length ? ` · ticket ${brl(geral / validas.length)}` : ''}</small></div>`
      + totais.map(t => `<button type="button" class="tf" data-tf="${esc(t.forma_nome)}">${ico(ICONE_FORMA[t.tipo] || 'recibo', 'p')}<span>${esc(t.forma_nome)}</span><b>${brl(t.valor)}</b><small>${t.qtd} pag.${+t.taxas ? ` · taxas ${brl(t.taxas)}` : ''}</small></button>`).join('')
      + (canc.length ? `<div class="tf tf-canc"><span>Canceladas</span><b>${brl(canc.reduce((a, v) => a + +v.total, 0))}</b><small>${canc.length} venda${canc.length > 1 ? 's' : ''}</small></div>` : '');
    $('#v-totais', el).onclick = e => {
      const b = e.target.closest('[data-tf]'); if (!b) return;
      filtroForma = filtroForma === b.dataset.tf ? '' : b.dataset.tf;
      $('#v-forma', el).value = filtroForma; desenharLista();
    };
  }

  function resumoItens(v) {
    const its = v.itens_venda || [];
    const txt = its.map(i => `${i.unidade === 'kg' ? qtd(i.quantidade, 'kg') : num(i.quantidade, 0) + '×'} ${i.descricao}`).join(', ');
    return txt || '—';
  }
  function formasDe(v) {
    return [...new Set((v.pagamentos || []).map(p => p.forma_nome))].join(' + ') || '—';
  }

  function desenharLista() {
    $$('.tf[data-tf]', el).forEach(b => b.classList.toggle('ativo', b.dataset.tf === filtroForma));
    const lista = vendas.filter(v => (!filtroStatus || v.status === filtroStatus) && (!filtroForma || (v.pagamentos || []).some(p => p.forma_nome === filtroForma)));
    $('#v-sub', el).textContent = vendas.length ? `${lista.length} de ${vendas.length} venda${vendas.length > 1 ? 's' : ''}` : '';
    const alvo = $('#v-lista', el);
    if (!vendas.length) {
      alvo.innerHTML = vazio(dia === hojeISO() ? 'As vendas registradas hoje aparecem aqui.' : 'Nenhuma venda neste dia.', { titulo: 'Nenhuma venda', icone: 'recibo', acao: dia === hojeISO() ? '<a class="btn" href="#/vender">Fazer uma venda</a>' : '' });
      return;
    }
    alvo.replaceChildren(tabela([
      { titulo: 'Nº', render: v => `<b>${v.id}</b>`, classe: 'col-num so-computador' },
      { titulo: 'Hora', render: v => hora(v.data_hora), classe: 'so-computador' },
      { titulo: 'Itens', principal: true, classe: 'venda-cel', render: v => `<span class="so-celular venda-num">Nº ${v.id} · ${hora(v.data_hora)}</span><span class="itens-resumo${v.status === 'cancelada' ? ' riscado' : ''}">${esc(resumoItens(v))}</span>${v.cliente ? `<small>${esc(v.cliente)}</small>` : ''}` },
      { titulo: 'Forma', render: v => esc(formasDe(v)) },
      { titulo: 'Total', alinhar: 'dir', render: v => `<b class="${v.status === 'cancelada' ? 'riscado mudo' : ''}">${brl(v.total)}</b>${+v.desconto ? `<small>desc. ${brl(v.desconto)}</small>` : ''}` },
      { titulo: 'Status', render: v => seloVenda(v.status) }
    ], lista, { aoClicar: v => detalhes(v.id), vazio: 'Nenhuma venda com esses filtros.' }));
  }

  async function detalhes(id) {
    let v;
    try { v = await ctx.q('vendas').select('*, itens_venda(*), pagamentos(*)').eq('id', id).single(); }
    catch (e) { toast(mensagemErro(e), 'erro'); return; }
    const its = (v.itens_venda || []).sort((a, b) => a.id - b.id);
    const pags = v.pagamentos || [];
    const pixPend = pags.filter(p => p.tipo === 'pix' && !p.confirmado).reduce((a, p) => a + +p.valor, 0);
    const corpo = `<div class="venda-det">
      <div class="linha entre mb-2"><span class="mudo">${dataHora(v.data_hora)}${v.encomenda_id ? ` · encomenda nº ${v.encomenda_id}` : ''}</span>${seloVenda(v.status)}</div>
      ${v.status === 'cancelada' ? `<div class="aviso perigo mb-2">${ico('alerta', 'p')}<span>Cancelada em ${dataHora(v.cancelada_em)}${v.motivo_cancelamento ? `: ${esc(v.motivo_cancelamento)}` : ''}. O estoque foi devolvido.</span></div>` : ''}
      <table class="tab"><thead><tr><th>Item</th><th class="dir">Qtd.</th><th class="dir">Preço</th><th class="dir">Subtotal</th></tr></thead><tbody>
        ${its.map(i => `<tr><td>${esc(i.descricao)}</td><td class="dir">${esc(qtd(i.quantidade, i.unidade))}</td><td class="dir">${brl(i.preco_unitario)}</td><td class="dir">${brl(i.subtotal)}</td></tr>`).join('')}
      </tbody></table>
      <dl class="lista-def mt-2">
        ${+v.desconto ? `<dt>Subtotal</dt><dd>${brl(v.subtotal)}</dd><dt>Desconto</dt><dd class="perigo-t">−${brl(v.desconto)}</dd>` : ''}
        <dt><b>Total</b></dt><dd>${brl(v.total)}</dd>
        ${pags.map(p => `<dt>${ico(ICONE_FORMA[p.tipo] || 'recibo', 'p')} ${esc(p.forma_nome)}${p.antecipado ? ' (sinal)' : ''}${p.tipo === 'pix' && !p.confirmado ? ' · <span class="alerta-t">a confirmar</span>' : ''}</dt><dd>${brl(p.valor)}${+p.troco ? `<small class="mudo"> troco ${brl(p.troco)}</small>` : ''}</dd>`).join('')}
        ${+v.taxas_total ? `<dt>Taxas</dt><dd class="mudo">${brl(v.taxas_total)}</dd>` : ''}
        <dt>Custo dos produtos</dt><dd class="mudo">${brl(v.custo_total)}</dd>
        <dt>Lucro bruto</dt><dd class="ok-t">${brl(+v.total - +v.custo_total - +v.taxas_total)}</dd>
      </dl>
      ${v.cliente || v.observacao ? `<p class="nota mt-2">${v.cliente ? `<b>Cliente:</b> ${esc(v.cliente)}<br>` : ''}${v.observacao ? `<b>Obs.:</b> ${esc(v.observacao)}` : ''}</p>` : ''}
    </div>`;
    const acoes = [];
    if (v.status !== 'cancelada') acoes.push({ rotulo: 'Cancelar venda', tipo: 'fantasma', valor: 'cancelar' });
    if (pixPend > 0 && v.status !== 'cancelada') {
      acoes.push({ rotulo: 'Mostrar QR', tipo: 'sec', valor: 'qr' });
      acoes.push({ rotulo: 'Confirmar Pix', tipo: 'primario', aoClicar: async () => { await ctx.rpc('confirmar_pix', { p_venda_id: v.id }); toast(`Pix da venda nº ${v.id} confirmado.`); return 'ok'; } });
    } else acoes.push({ rotulo: 'Fechar', tipo: 'primario', valor: null });
    const r = await modal({ titulo: `Venda nº ${v.id}`, corpo, acoes });
    if (r === 'ok') carregar();
    else if (r === 'qr') { const x = await mostrarPix(ctx, { valor: pixPend, vendaId: v.id, titulo: `Pix da venda nº ${v.id}` }); if (x === 'recebido') { toast('Pix confirmado.'); carregar(); } }
    else if (r === 'cancelar') cancelar(v);
  }

  async function cancelar(v) {
    const r = await formulario([
      { nome: 'motivo', rotulo: 'Motivo do cancelamento', tipo: 'textarea', largura: 'inteira', obrigatorio: true, placeholder: 'Ex.: cliente desistiu, lançada em dobro', maxlength: 200 }
    ], {}, {
      titulo: `Cancelar a venda nº ${v.id}?`, sub: `${brl(v.total)} · os itens voltam para o estoque. Não dá para desfazer.`, salvarTexto: 'Cancelar venda', cancelarTexto: 'Voltar', largura: 'estreito',
      aoSalvar: x => ctx.rpc('cancelar_venda', { p_venda_id: v.id, p_motivo: x.motivo })
    });
    if (r) { toast(`Venda nº ${v.id} cancelada.`); carregar(); }
  }

  await carregar();
}
