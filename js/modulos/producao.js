/* Produção: "Assei agora" com prévia da baixa de insumos, produções do dia (excluir) e fechamento do dia (perdas). */
import { $, $$, h, esc, ico, brl, qtd, num, pct, hora, data, hojeISO, somarDias, diaSemana, paraNumero, toast, confirmar, formulario, vazio, carregando, ocupado, tabela } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { limitesDia } from '../operacao.js';

export const titulo = 'Produção';

export async function render(el, ctx) {
  let produtos = [], ficha = [], insumos = [];
  let dia = hojeISO();
  let sel = +localStorage.getItem('va_prod_ultimo') || null;

  el.innerHTML = `<div class="grade">
      <section class="cartao c5 assei" id="p-form-cartao"><div class="cartao-topo"><div><h2>${ico('chama')} Assei agora</h2><p class="sub">Registre o que saiu da churrasqueira. Os insumos da ficha técnica são baixados e o pronto entra no estoque.</p></div></div>
        <div id="p-form">${carregando()}</div></section>
      <div class="c7 pilha">
        <section class="cartao justo">
          <div class="cartao-topo"><div><h2 id="p-lista-t">Produções</h2><p class="sub" id="p-lista-s"></p></div>
            <div class="seletor-dia">
              <button class="btn sec btn-ic peq" type="button" data-dia="-1" aria-label="Dia anterior">${ico('esquerda', 'p')}</button>
              <input class="entrada" type="date" id="p-dia" aria-label="Data">
              <button class="btn sec btn-ic peq" type="button" data-dia="1" aria-label="Próximo dia">${ico('direita', 'p')}</button></div></div>
          <div id="p-lista"></div>
        </section>
        <section class="cartao justo" id="p-fech"></section>
      </div>
    </div>`;

  // ---------------------------------------------------------------- dados
  async function carregarBase() {
    [produtos, ficha, insumos] = await Promise.all([
      ctx.q('produtos').select('*').eq('controle', 'producao').order('ordem').order('nome'),
      ctx.q('ficha_tecnica').select('*'),
      ctx.q('insumos').select('*')
    ]);
  }
  const prod = id => produtos.find(p => p.id === id);

  // ---------------------------------------------------------------- formulário
  function desenharForm() {
    const alvo = $('#p-form', el);
    const ativos = produtos.filter(p => p.ativo);
    if (!ativos.length) {
      alvo.innerHTML = vazio('Nenhum produto com controle de produção. Em Produtos e preços, marque os assados como "produção".', { icone: 'chama', acao: '<a class="btn sec" href="#/produtos">Produtos e preços</a>' });
      return;
    }
    if (!ativos.some(p => p.id === sel)) sel = ativos[0].id;
    alvo.innerHTML = `<form id="p-f" novalidate autocomplete="off">
        <div class="prod-escolha" role="radiogroup" aria-label="Produto">${ativos.map(p => `<button type="button" role="radio" class="prod-op" data-p="${p.id}" aria-checked="${p.id === sel}" style="--cor:${esc(p.cor || 'var(--marca)')}">
          <b>${esc(p.nome)}</b><small>${esc(qtd(p.estoque_pronto, p.unidade_venda))} pronto</small></button>`).join('')}</div>
        <div class="form-grade mt-2">
          <div class="campo"><label for="p-qtd" id="p-qtd-rot">Quantidade</label>
            <div class="com-afixo tem-suf"><input id="p-qtd" class="num entrada-grande" inputmode="decimal" placeholder="0"><span class="afixo suf" id="p-qtd-suf">un</span></div>
            <div class="valores-rapidos" id="p-rapidos"></div></div>
          <div class="campo" id="p-pronta-c"><label for="p-pronta">Peso pronto <span class="mudo">(opcional)</span></label>
            <div class="com-afixo tem-suf"><input id="p-pronta" class="num entrada-grande" inputmode="decimal"><span class="afixo suf">kg</span></div>
            <span class="ajuda" id="p-pronta-a"></span></div>
          <div class="campo inteira"><label for="p-obs">Observação <span class="mudo">(opcional)</span></label><input id="p-obs" class="entrada" maxlength="200" placeholder="Ex.: fornada das 11h"></div>
        </div>
        <div id="p-previa" class="previa"></div>
        <div class="form-acoes"><button class="btn grande bloco" type="submit" id="p-salvar">${ico('ok')}Registrar produção</button></div>
      </form>`;
    trocarProduto();
  }
  function trocarProduto() {
    const p = prod(sel); if (!p) return;
    $$('.prod-op', el).forEach(b => b.setAttribute('aria-checked', +b.dataset.p === sel));
    const kg = p.unidade_venda === 'kg';
    $('#p-qtd-rot', el).textContent = kg ? 'Peso cru' : 'Quantidade';
    $('#p-qtd-suf', el).textContent = kg ? 'kg' : 'un';
    $('#p-pronta-c', el).hidden = !kg;
    $('#p-pronta', el).value = '';
    $('#p-pronta', el).placeholder = '';
    $('#p-rapidos', el).innerHTML = (kg ? [5, 10, 15, 20] : [5, 10, 15, 20, 30]).map(v => `<button type="button" data-q="${v}">${v}${kg ? ' kg' : ''}</button>`).join('');
    previa();
  }
  function lerQtd() { return paraNumero($('#p-qtd', el)?.value); }
  function previa() {
    const p = prod(sel), alvo = $('#p-previa', el); if (!p || !alvo) return;
    const q = lerQtd() || 0;
    const kg = p.unidade_venda === 'kg';
    const rend = +p.rendimento_pct > 0 ? +p.rendimento_pct : 100;
    const prontaInf = paraNumero($('#p-pronta', el).value);
    const prontaEst = kg ? Math.round(q * rend / 10) / 1000 : q;
    if (kg) {
      $('#p-pronta', el).placeholder = q ? num(prontaEst, 3) : '';
      $('#p-pronta-a', el).textContent = q && prontaInf ? `Rendimento medido: ${pct(prontaInf / q * 100, 1)} (média atual ${pct(rend, 1)})` : `Sem pesar, usa o rendimento médio de ${pct(rend, 1)}.`;
    }
    const linhas = ficha.filter(f => f.produto_id === p.id).map(f => {
      const i = insumos.find(x => x.id === f.insumo_id) || { nome: '?', unidade: '', estoque_atual: 0, custo_medio: 0 };
      const consumo = Math.round(f.quantidade * q * 1000) / 1000;
      return { i, consumo, depois: +i.estoque_atual - consumo, custo: consumo * +i.custo_medio };
    });
    const custo = linhas.reduce((a, l) => a + l.custo, 0);
    const pronta = prontaInf || prontaEst;
    if (!linhas.length) {
      alvo.innerHTML = `<div class="aviso alerta">${ico('alerta', 'p')}<span>${esc(p.nome)} não tem ficha técnica: a produção entra no estoque com custo zero. <a class="link" href="#/produtos">Montar a ficha</a></span></div>`;
      return;
    }
    if (!q) { alvo.innerHTML = `<p class="nota">Informe a quantidade para ver a baixa de insumos e o custo.</p>`; return; }
    alvo.innerHTML = `<div class="previa-cab"><b>Prévia da baixa de insumos</b><span class="mudo">${esc(qtd(q, kg ? 'kg' : 'un'))}${kg ? ' cru' : ''}</span></div>
      <table class="tab previa-tab"><thead><tr><th>Insumo</th><th class="dir">Sai</th><th class="dir">Saldo depois</th><th class="dir">Custo</th></tr></thead><tbody>
      ${linhas.map(l => `<tr><td>${esc(l.i.nome)}</td><td class="dir">${esc(qtd(l.consumo, l.i.unidade))}</td>
        <td class="dir ${l.depois < 0 ? 'perigo-t forte' : l.depois < +l.i.estoque_minimo ? 'alerta-t' : 'mudo'}">${esc(qtd(Math.round(l.depois * 1000) / 1000, l.i.unidade))}</td><td class="dir">${brl(l.custo)}</td></tr>`).join('')}
      </tbody></table>
      <dl class="previa-res"><div><dt>Custo total</dt><dd>${brl(custo)}</dd></div>
        <div><dt>Entra pronto</dt><dd>${esc(qtd(pronta, kg ? 'kg' : 'un'))}</dd></div>
        <div><dt>Custo por ${kg ? 'kg' : 'un'}</dt><dd>${pronta > 0 ? brl(custo / pronta) : '—'}</dd></div></dl>
      ${linhas.some(l => l.depois < 0) ? `<div class="aviso alerta mt-1">${ico('alerta', 'p')}<span>Algum insumo vai ficar negativo. Registre a compra depois para acertar o estoque.</span></div>` : ''}`;
  }

  el.addEventListener('click', e => {
    const b = e.target.closest('.prod-op');
    if (b) { sel = +b.dataset.p; localStorage.setItem('va_prod_ultimo', sel); trocarProduto(); $('#p-qtd', el).focus(); return; }
    const r = e.target.closest('[data-q]');
    if (r) { $('#p-qtd', el).value = r.dataset.q; previa(); return; }
    const d = e.target.closest('[data-dia]');
    if (d) { dia = somarDias(dia, +d.dataset.dia); carregarDia(); }
  });
  el.addEventListener('input', e => { if (e.target.id === 'p-qtd' || e.target.id === 'p-pronta') previa(); });
  el.addEventListener('submit', async e => {
    e.preventDefault();
    const p = prod(sel), q = lerQtd();
    if (!p) return;
    if (!(q > 0)) { toast('Informe a quantidade produzida.', 'erro'); $('#p-qtd', el).focus(); return; }
    const pronta = p.unidade_venda === 'kg' ? paraNumero($('#p-pronta', el).value) : null;
    const payload = { produto_id: p.id, qtd_base: q, observacao: $('#p-obs', el).value.trim() || null };
    if (pronta) payload.qtd_pronta = pronta;
    if (dia !== hojeISO()) payload.data = dia;
    try {
      const r = await ocupado($('#p-salvar', el), ctx.rpc('registrar_producao', { p: payload }));
      toast(`${p.nome}: ${qtd(r.qtd_pronta, p.unidade_venda)} pronto · custo ${brl(r.custo_total)} (${brl(r.custo_unitario)}/${p.unidade_venda}).`);
      $('#p-qtd', el).value = ''; $('#p-obs', el).value = '';
      await carregarBase(); desenharForm(); carregarDia();
    } catch (err) { toast(mensagemErro(err), 'erro'); }
  });
  $('#p-dia', el).addEventListener('change', e => { if (e.target.value) { dia = e.target.value; carregarDia(); } });

  // ---------------------------------------------------------------- produções do dia
  async function carregarDia() {
    $('#p-dia', el).value = dia;
    $('#p-lista-t', el).textContent = dia === hojeISO() ? 'Produções de hoje' : `Produções de ${diaSemana(dia)} ${data(dia)}`;
    const alvo = $('#p-lista', el);
    alvo.innerHTML = carregando();
    try {
      const lista = await ctx.q('producoes').select('*').eq('data', dia).order('id', { ascending: false });
      const custo = lista.reduce((a, x) => a + +x.custo_total, 0);
      $('#p-lista-s', el).textContent = lista.length ? `${lista.length} registro${lista.length > 1 ? 's' : ''} · custo ${brl(custo)}` : '';
      alvo.replaceChildren(tabela([
        { titulo: 'Produto', principal: true, render: x => `<b>${esc(prod(x.produto_id)?.nome || 'Produto')}</b><small>${hora(x.criado_em)}${x.observacao ? ` · ${esc(x.observacao)}` : ''}</small>` },
        { titulo: 'Produzido', alinhar: 'dir', classe: 'nw', render: x => { const u = prod(x.produto_id)?.unidade_venda || 'un'; return `<b>${esc(qtd(x.qtd_pronta, u))}</b>${u === 'kg' ? `<small>${esc(qtd(x.qtd_base, 'kg'))} cru</small>` : ''}`; } },
        { titulo: 'Rendimento', alinhar: 'dir', classe: 'nw', render: x => prod(x.produto_id)?.unidade_venda === 'kg' ? (x.rendimento_real ? pct(x.rendimento_real, 1) : `<span class="mudo">${pct(+x.qtd_pronta / +x.qtd_base * 100, 0)} est.</span>`) : '<span class="mudo">—</span>' },
        { titulo: 'Custo', alinhar: 'dir', classe: 'nw', render: x => `${brl(x.custo_total)}<small>${brl(x.custo_unitario)}/${prod(x.produto_id)?.unidade_venda || 'un'}</small>` },
        { titulo: '', classe: 'acoes', render: x => `<div class="acoes-linha"><button type="button" class="btn fantasma perigo peq btn-ic" data-excluir="${x.id}" aria-label="Excluir produção" title="Excluir (estorna os insumos)">${ico('lixo', 'p')}</button></div>` }
      ], lista, { vazio: dia === hojeISO() ? 'Nada produzido hoje ainda.' : 'Nenhuma produção neste dia.' }));
    } catch (e) { alvo.innerHTML = `<div class="aviso perigo" style="margin:0 24px 20px">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; }
    desenharFechamento();
  }
  $('#p-lista', el).addEventListener('click', async e => {
    const b = e.target.closest('[data-excluir]'); if (!b) return;
    if (!await confirmar('Excluir esta produção? Os insumos voltam para o estoque e o pronto é retirado.', { titulo: 'Excluir produção', perigo: true, sim: 'Excluir' })) return;
    try { await ctx.rpc('excluir_producao', { p_id: +b.dataset.excluir }); toast('Produção excluída.'); await carregarBase(); desenharForm(); carregarDia(); }
    catch (err) { toast(mensagemErro(err), 'erro'); }
  });

  // ---------------------------------------------------------------- fechamento do dia
  const deixados = new Set();
  async function desenharFechamento() {
    const alvo = $('#p-fech', el);
    const sobras = produtos.filter(p => +p.estoque_pronto > 0);
    let perdas = [];
    try {
      const { ini, fim } = limitesDia(hojeISO());
      perdas = await ctx.q('movimentos_estoque').select('*').eq('tipo', 'perda').not('produto_id', 'is', null).gte('data_hora', ini).lt('data_hora', fim);
    } catch { perdas = []; }
    const perdido = perdas.reduce((a, m) => a + Math.abs(+m.quantidade * +m.custo_unitario), 0);
    const valorSobra = sobras.reduce((a, p) => a + +p.estoque_pronto * +p.custo_pronto, 0);
    alvo.innerHTML = `<div class="cartao-topo"><div><h2>Fechamento do dia</h2><p class="sub">O que sobrou pronto: descarte ou deixe para amanhã.</p></div>
        <div class="fech-perdido${perdido > 0 ? ' tem' : ''}"><small>Perdido hoje</small><b>${brl(perdido)}</b></div></div>
      ${sobras.length ? `<ul class="fech-lista">${sobras.map(p => `<li class="${deixados.has(p.id) ? 'deixado' : ''}" data-id="${p.id}">
          <span class="cresce"><b>${esc(p.nome)}</b><small>${esc(qtd(p.estoque_pronto, p.unidade_venda))} pronto · custo ${brl(+p.estoque_pronto * +p.custo_pronto)}</small></span>
          ${deixados.has(p.id) ? `<span class="selo info">Fica para amanhã</span>` : `<button type="button" class="btn fantasma peq" data-deixar>Fica para amanhã</button>`}
          <button type="button" class="btn sec peq" data-perda>${ico('lixo', 'p')}Perda</button></li>`).join('')}</ul>
        <div class="cartao-pe linha" style="padding:12px 24px 16px;margin-top:0"><span>Valor de custo das sobras</span><b>${brl(valorSobra)}</b></div>`
      : vazio('Nada sobrando no estoque pronto.', { icone: 'ok' })}`;
  }
  $('#p-fech', el).addEventListener('click', async e => {
    const li = e.target.closest('[data-id]'); if (!li) return;
    const p = prod(+li.dataset.id); if (!p) return;
    if (e.target.closest('[data-deixar]')) { deixados.add(p.id); desenharFechamento(); return; }
    if (!e.target.closest('[data-perda]')) return;
    const r = await formulario([
      { nome: 'quantidade', rotulo: `Quantidade perdida (${p.unidade_venda})`, tipo: 'qtd', unidade: p.unidade_venda, obrigatorio: true, min: 0.001, largura: 'inteira',
        ajuda: `Há ${qtd(p.estoque_pronto, p.unidade_venda)} pronto. Custo de ${brl(p.custo_pronto)}/${p.unidade_venda}.` },
      { nome: 'observacao', rotulo: 'Motivo', tipo: 'select', largura: 'inteira', opcoes: ['Descarte do fim do dia', 'Passou do ponto', 'Caiu / estragou', 'Consumo próprio', 'Doação'] }
    ], { quantidade: +p.estoque_pronto, observacao: 'Descarte do fim do dia' }, {
      titulo: `Perda de ${p.nome}`, salvarTexto: 'Registrar perda', largura: 'estreito',
      aoSalvar: v => ctx.rpc('registrar_perda', { p: { produto_id: p.id, quantidade: v.quantidade, observacao: v.observacao } })
    });
    if (r) { toast(`Perda registrada: ${qtd(r.quantidade, p.unidade_venda)} de ${p.nome} (${brl(r.quantidade * p.custo_pronto)}).`); await carregarBase(); desenharForm(); desenharFechamento(); }
  });

  try { await carregarBase(); } catch (e) { $('#p-form', el).innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; return; }
  desenharForm();
  carregarDia();
}
