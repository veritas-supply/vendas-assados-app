/* Compras: lista do mês, nova compra (itens dinâmicos com os insumos cadastrados e o preço do fornecedor),
   cadastro rápido de insumo dentro da compra, alerta de alta de custo, detalhe e exclusão (desfaz o estoque).
   Rotas: #/compras · #/compras/nova[?fornecedor=ID][&insumo=ID] */
import { $, $$, h, esc, ico, selo, brl, qtd, pct, data, hojeISO, paraNumero, toast, modal, confirmar, tabela,
  carregando, kpi, ocupado } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { seletorMes, inicioMes, fimMes, nomeMes, erroHTML, brlU } from '../gestao.js';
import { formInsumo } from './insumos.js';

export const titulo = 'Compras';

let mesEscolhido = inicioMes(hojeISO());

export async function render(el, ctx) {
  el.classList.add('g-tela');
  if (ctx.params[0] === 'nova') return novaCompra(el, ctx);
  ctx.titulo('Compras');
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Cada compra dá entrada no estoque dos insumos e atualiza o custo médio deles.</p>
      <div class="pg-acoes"><span id="c-mes"></span><a class="btn" href="#/compras/nova">${ico('mais', 'p')}Nova compra</a></div></div>
    <div class="kpis" id="c-kpis"></div>
    <section class="cartao justo"><div class="cartao-topo"><div><h2 id="c-tit">Compras</h2><p class="sub">Clique numa compra para ver os itens.</p></div></div>
      <div id="c-lista">${carregando()}</div></section>`;
  $('#c-mes', el).append(seletorMes(mesEscolhido, v => { mesEscolhido = v; carregar(); }));

  async function carregar() {
    const lista = $('#c-lista', el);
    lista.innerHTML = carregando('Carregando compras…');
    $('#c-tit', el).textContent = `Compras de ${nomeMes(mesEscolhido)}`;
    try {
      const linhas = await ctx.q('compras').select('*, fornecedores(nome), itens_compra(id)')
        .gte('data', mesEscolhido).lte('data', fimMes(mesEscolhido)).order('data', { ascending: false }).order('id', { ascending: false });
      const total = linhas.reduce((a, c) => a + +c.total, 0);
      const doCaixa = linhas.filter(c => c.pago_do_caixa).reduce((a, c) => a + +c.total, 0);
      const porForn = {};
      linhas.forEach(c => { const n = c.fornecedores?.nome || 'Sem fornecedor'; porForn[n] = (porForn[n] || 0) + +c.total; });
      const maior = Object.entries(porForn).sort((a, b) => b[1] - a[1])[0];
      $('#c-kpis', el).innerHTML = [
        kpi({ rotulo: 'Total do mês', valor: brl(total), sub: `${linhas.length} ${linhas.length === 1 ? 'compra' : 'compras'}`, destaque: true }),
        kpi({ rotulo: 'Pago do caixa', valor: brl(doCaixa), sub: 'Saiu do dinheiro do caixa' }),
        kpi({ rotulo: 'Maior fornecedor', valor: maior ? brl(maior[1]) : '—', sub: maior ? esc(maior[0]) : 'Nenhuma compra no mês' })
      ].join('');
      lista.replaceChildren(tabela([
        { titulo: 'Data', render: c => `<span class="num">${esc(data(c.data))}</span>` },
        { titulo: 'Fornecedor', principal: true, render: c => `<span class="forte">${esc(c.fornecedores?.nome || 'Sem fornecedor')}</span>${c.observacao ? `<small>${esc(c.observacao)}</small>` : ''}` },
        { titulo: 'Itens', alinhar: 'dir', render: c => esc(String(c.itens_compra?.length ?? '—')) },
        { titulo: 'Pagamento', render: c => (c.pago_do_caixa ? selo('Do caixa', 'alerta') : selo('Fora do caixa', '')) },
        { titulo: 'Total', alinhar: 'dir', render: c => `<span class="forte">${esc(brl(c.total))}</span>` }
      ], linhas, {
        aoClicar: c => detalheCompra(ctx, c.id, carregar),
        vazio: `Nenhuma compra em ${nomeMes(mesEscolhido)}.`,
        rodape: linhas.length ? ['Total', '', '', '', esc(brl(total))] : null
      }));
    } catch (e) { lista.innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
  }
  carregar();
}

/* Detalhe da compra em modal (também usado em Fornecedores). aoMudar() roda depois de excluir. */
export function detalheCompra(ctx, id, aoMudar) {
  const corpo = h('div', { html: carregando() });
  let compra = null;
  return modal({
    titulo: `Compra nº ${id}`, largura: 'largo', corpo,
    acoes: [
      { rotulo: 'Excluir compra', tipo: 'perigo', aoClicar: async () => {
        if (!compra) return false;
        const ok = await confirmar(`Excluir a compra nº ${id} de ${brl(compra.total)}? As quantidades saem do estoque dos insumos (o custo médio não é recalculado).`, { titulo: 'Excluir compra', perigo: true, sim: 'Excluir' });
        if (!ok) return false;
        await ctx.rpc('excluir_compra', { p_id: id });
        toast('Compra excluída e estoque corrigido.');
        aoMudar?.();
      } },
      { rotulo: 'Fechar', valor: null }
    ],
    aoAbrir: async ({ dlg }) => {
      try {
        const [c, itens] = await Promise.all([
          ctx.q('compras').select('*, fornecedores(nome)').eq('id', id).single(),
          ctx.q('itens_compra').select('*, insumos(nome, unidade)').eq('compra_id', id).order('id')
        ]);
        compra = c;
        $('.dlg-topo p', dlg)?.remove();
        $('.dlg-topo h2', dlg).insertAdjacentHTML('afterend', `<p>${esc(data(c.data))} · ${esc(c.fornecedores?.nome || 'Sem fornecedor')}</p>`);
        corpo.innerHTML = `<div class="g-resumo-linha">
            <div><span>Total</span><b>${esc(brl(c.total))}</b></div>
            <div><span>Itens</span><b>${itens.length}</b></div>
            <div><span>Pagamento</span><b>${c.pago_do_caixa ? 'Dinheiro do caixa' : 'Fora do caixa'}</b></div>
          </div>${c.observacao ? `<p class="nota mb-2">${esc(c.observacao)}</p>` : ''}`;
        corpo.append(tabela([
          { titulo: 'Insumo', principal: true, render: i => `<span class="forte">${esc(i.insumos?.nome || '(excluído)')}</span>` },
          { titulo: 'Quantidade', alinhar: 'dir', render: i => esc(qtd(i.quantidade, i.insumos?.unidade || 'un')) },
          { titulo: 'Preço unit.', alinhar: 'dir', render: i => esc(brlU(i.preco_unitario)) },
          { titulo: 'Subtotal', alinhar: 'dir', render: i => `<span class="forte">${esc(brl(i.subtotal))}</span>` }
        ], itens, { vazio: 'Sem itens.', rodape: ['Total', '', '', esc(brl(c.total))] }));
      } catch (e) { corpo.innerHTML = erroHTML(e); }
    }
  });
}

// ==================================================================== Nova compra
async function novaCompra(el, ctx) {
  ctx.titulo('Nova compra');
  el.innerHTML = carregando();
  let insumos, forns, precos;
  try {
    [insumos, forns, precos] = await Promise.all([
      ctx.q('v_insumos').select('id,nome,unidade,custo_medio,estoque_atual,categoria_nome,fornecedor_id,ativo').eq('ativo', true).order('nome'),
      ctx.q('fornecedores').select('id,nome,ativo').eq('ativo', true).order('nome'),
      ctx.q('precos_fornecedor').select('fornecedor_id,insumo_id,preco,atualizado_em')
    ]);
  } catch (e) { el.innerHTML = erroHTML(e); return; }

  const fornInicial = Number(ctx.query.get('fornecedor')) || null;
  const insInicial = Number(ctx.query.get('insumo')) || null;
  const insPorId = new Map(insumos.map(i => [i.id, i]));
  const opcoesInsumo = () => {
    const grupos = {};
    insumos.forEach(i => { (grupos[i.categoria_nome || 'Sem categoria'] ??= []).push(i); });
    return '<option value="">Escolha o insumo…</option>' + Object.entries(grupos).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
      .map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(i => `<option value="${i.id}">${esc(i.nome)} (${esc(i.unidade)})</option>`).join('')}</optgroup>`).join('')
      + '<option value="novo">+ Cadastrar novo insumo…</option>';
  };

  el.innerHTML = `<a class="link g-volta" href="#/compras">${ico('esquerda', 'p')}Compras</a>
    <form class="grade g-compra" novalidate autocomplete="off">
      <div class="c9 pilha">
        <section class="cartao">
          <div class="cartao-topo"><div><h2>Dados da compra</h2><p class="sub">Com o fornecedor escolhido, o preço vem da tabela dele.</p></div></div>
          <div class="form-grade">
            <div class="campo"><label for="nc-forn">Fornecedor</label><select id="nc-forn" class="entrada"><option value="">Sem fornecedor</option>
              ${forns.map(f => `<option value="${f.id}"${f.id === fornInicial ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></div>
            <div class="campo"><label for="nc-data">Data</label><input id="nc-data" class="entrada" type="date" value="${hojeISO()}" max="${hojeISO()}" required></div>
            <div class="campo inteira"><label class="check" for="nc-caixa"><input type="checkbox" id="nc-caixa">Paguei com dinheiro do caixa</label>
              <span class="ajuda">O valor sai do caixa aberto agora e entra no fechamento. Precisa haver um caixa aberto.</span></div>
            <div class="campo inteira"><label for="nc-obs">Observação</label><input id="nc-obs" class="entrada" maxlength="200" placeholder="Ex.: nota 1234, entrega de sábado"></div>
          </div>
        </section>
        <section class="cartao">
          <div class="cartao-topo"><div><h2>Itens</h2><p class="sub">Escolha os insumos cadastrados. Quantidade na unidade do insumo e preço por unidade.</p></div>
            <div class="cartao-acoes"><button class="btn fantasma peq" type="button" id="nc-novo-ins">${ico('mais', 'p')}Cadastrar insumo</button></div></div>
          <div class="g-itens-cab" aria-hidden="true"><span>Insumo</span><span>Quantidade</span><span>Preço unit.</span><span>Subtotal</span><span></span></div>
          <div class="g-itens" id="nc-itens"></div>
          <button type="button" class="btn sec mt-2" id="nc-add">${ico('mais', 'p')}Adicionar item</button>
        </section>
      </div>
      <aside class="c3 g-compra-lado">
        <section class="cartao g-total-compra">
          <span class="g-total-rot">Total da compra</span>
          <b class="g-total-val" id="nc-total">${brl(0)}</b>
          <span class="nota" id="nc-resumo">Nenhum item</span>
          <div class="aviso perigo mt-2" id="nc-erro" hidden></div>
          <button type="submit" class="btn grande bloco mt-2" id="nc-salvar">${ico('ok', 'p')}Salvar compra</button>
          <a class="btn fantasma bloco mt-1" href="#/compras">Cancelar</a>
        </section>
      </aside>
    </form>`;
  if (!insumos.length) {
    $('#nc-itens', el).insertAdjacentHTML('beforebegin', `<div class="aviso info mb-2" id="nc-sem-ins">${ico('info')}<span>Nenhum insumo cadastrado ainda. Use <b>Cadastrar insumo</b> (ou escolha "+ Cadastrar novo insumo" na lista) para criar o primeiro.</span></div>`);
  }

  const form = $('form', el), elItens = $('#nc-itens', el);
  const fornAtual = () => Number($('#nc-forn', el).value) || null;
  const precoForn = (f, i) => precos.find(p => p.fornecedor_id === f && p.insumo_id === i);
  const fmt = (n, casas) => (n === null || n === undefined ? '' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: Math.max(casas, 4) }).format(n).replace(/\./g, ''));

  function linhaItem() {
    const lin = h('div', { class: 'g-item' });
    lin.innerHTML = `<div class="campo g-i-ins"><label class="so-celular">Insumo</label><select class="entrada" data-ins aria-label="Insumo">${opcoesInsumo()}</select><span class="ajuda" data-dica></span></div>
      <div class="campo g-i-qtd"><label class="so-celular">Quantidade</label><div class="com-afixo tem-suf"><input class="entrada num" inputmode="decimal" data-qtd aria-label="Quantidade" placeholder="0"><span class="afixo suf" data-un>un</span></div></div>
      <div class="campo g-i-preco"><label class="so-celular">Preço unit.</label><div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input class="entrada num" inputmode="decimal" data-preco aria-label="Preço por unidade" placeholder="0,00"></div></div>
      <div class="g-i-sub"><span class="so-celular">Subtotal</span><b data-sub>${brl(0)}</b></div>
      <button type="button" class="btn fantasma perigo btn-ic peq g-i-rem" data-rem aria-label="Remover item" title="Remover item">${ico('lixo', 'p')}</button>`;
    lin._precoManual = false;
    const sel = $('[data-ins]', lin), iq = $('[data-qtd]', lin), ip = $('[data-preco]', lin);
    sel.addEventListener('change', async () => {
      if (sel.value === 'novo') { sel.value = ''; await cadastrarInsumo(sel); }
      lin._precoManual = false; preencherPreco(lin); recalc();
    });
    ip.addEventListener('input', () => { lin._precoManual = true; recalc(); });
    iq.addEventListener('input', recalc);
    iq.addEventListener('blur', () => { const n = paraNumero(iq.value); if (n !== null) iq.value = fmt(n, 0); });
    ip.addEventListener('blur', () => { const n = paraNumero(ip.value); if (n !== null) ip.value = fmt(n, 2); recalc(); });
    $('[data-rem]', lin).addEventListener('click', () => { lin.remove(); if (!$$('.g-item', elItens).length) elItens.append(linhaItem()); recalc(); });
    return lin;
  }

  function preencherPreco(lin) {
    const ins = insPorId.get(Number($('[data-ins]', lin).value));
    $('[data-un]', lin).textContent = ins?.unidade || 'un';
    if (!ins || lin._precoManual) return;
    const pf = fornAtual() && precoForn(fornAtual(), ins.id);
    const preco = pf ? +pf.preco : +ins.custo_medio || null;
    $('[data-preco]', lin).value = preco ? fmt(preco, 2) : '';
    lin._origem = pf ? `Preço do fornecedor (${data(pf.atualizado_em)})` : preco ? 'Último custo médio' : 'Sem preço anterior';
  }

  function recalc() {
    let total = 0, n = 0;
    $$('.g-item', elItens).forEach(lin => {
      const ins = insPorId.get(Number($('[data-ins]', lin).value));
      const q = paraNumero($('[data-qtd]', lin).value), p = paraNumero($('[data-preco]', lin).value);
      const sub = q > 0 && p >= 0 ? Math.round(q * p * 100) / 100 : 0;
      $('[data-sub]', lin).textContent = brl(sub);
      total += sub; if (ins && q > 0) n++;
      const dica = $('[data-dica]', lin);
      if (!ins) { dica.textContent = ''; dica.className = 'ajuda'; return; }
      const cm = +ins.custo_medio;
      const var_ = cm > 0 && p > 0 ? (p - cm) / cm * 100 : 0;
      dica.className = 'ajuda' + (var_ > 5 ? ' alerta-t' : var_ < -5 ? ' ok-t' : '');
      dica.textContent = `${lin._precoManual ? 'Preço digitado' : lin._origem || ''} · em estoque ${qtd(ins.estoque_atual, ins.unidade)}`
        + (Math.abs(var_) > 5 ? ` · ${var_ > 0 ? '+' : ''}${pct(var_, 0)} sobre o custo atual (${brlU(cm)})` : '');
    });
    $('#nc-total', el).textContent = brl(total);
    $('#nc-resumo', el).textContent = n ? `${n} ${n === 1 ? 'item' : 'itens'}` : 'Nenhum item';
  }

  // cadastro rápido: cria o insumo e já escolhe na linha
  async function cadastrarInsumo(sel) {
    const novo = await formInsumo(ctx, null, { comSaldoInicial: false });
    if (!novo) return;
    const ins = { id: novo.id, nome: novo.nome, unidade: novo.unidade, custo_medio: 0, estoque_atual: 0, categoria_nome: null, fornecedor_id: novo.fornecedor_id, ativo: true };
    insumos.push(ins); insumos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    insPorId.set(ins.id, ins);
    $$('[data-ins]', elItens).forEach(s => { const v = s.value; s.innerHTML = opcoesInsumo(); s.value = v; });
    const aviso = $('#nc-sem-ins', el); if (aviso) aviso.hidden = true;
    if (!sel) { const l = linhaItem(); elItens.append(l); sel = $('[data-ins]', l); }
    sel.value = String(ins.id);
    const lin = sel.closest('.g-item');
    lin._precoManual = false; preencherPreco(lin); recalc();
    $('[data-qtd]', lin).focus();
  }
  $('#nc-novo-ins', el).addEventListener('click', () => {
    const vazia = $$('[data-ins]', elItens).find(s => !s.value);
    cadastrarInsumo(vazia || null);
  });
  $('#nc-add', el).addEventListener('click', () => { const l = linhaItem(); elItens.append(l); $('[data-ins]', l).focus(); });
  $('#nc-forn', el).addEventListener('change', () => { $$('.g-item', elItens).forEach(preencherPreco); recalc(); });
  elItens.append(linhaItem());
  if (insInicial && insPorId.has(insInicial)) {
    const lin = $('.g-item', elItens);
    $('[data-ins]', lin).value = String(insInicial);
    preencherPreco(lin); recalc();
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const erro = $('#nc-erro', el); erro.hidden = true;
    const falhar = (msg, foco) => { erro.textContent = msg; erro.hidden = false; foco?.focus(); };
    const itens = [];
    for (const lin of $$('.g-item', elItens)) {
      const sel = $('[data-ins]', lin), iq = $('[data-qtd]', lin), ip = $('[data-preco]', lin);
      const id = Number(sel.value), q = paraNumero(iq.value), p = paraNumero(ip.value);
      if (!id && !iq.value.trim() && !ip.value.trim()) continue; // linha em branco
      if (!id) return falhar('Escolha o insumo de cada item.', sel);
      if (!(q > 0)) return falhar(`Informe a quantidade de "${insPorId.get(id).nome}".`, iq);
      if (p === null || p < 0) return falhar(`Informe o preço de "${insPorId.get(id).nome}".`, ip);
      itens.push({ insumo_id: id, quantidade: q, preco_unitario: p });
    }
    if (!itens.length) return falhar('Inclua pelo menos um item.', $('[data-ins]', elItens));
    const dataC = $('#nc-data', el).value;
    if (!dataC) return falhar('Informe a data da compra.', $('#nc-data', el));
    try {
      const r = await ocupado($('#nc-salvar', el), () => ctx.rpc('registrar_compra', { p: {
        fornecedor_id: fornAtual(), data: dataC, pago_do_caixa: $('#nc-caixa', el).checked,
        observacao: $('#nc-obs', el).value.trim() || null, itens } }));
      toast(`Compra registrada: ${brl(r.total)}.`);
      if (r.altas?.length) await alertaAltas(ctx, r.altas);
      mesEscolhido = inicioMes(dataC);
      if (location.hash.startsWith('#/compras/nova')) ctx.ir('compras');
    } catch (err) { falhar(mensagemErro(err)); }
  });
}

/* Modal: insumos que subiram mais de 5% e os produtos afetados (custo e preço sugerido novos). */
async function alertaAltas(ctx, altas) {
  const corpo = h('div');
  corpo.innerHTML = `<div class="aviso alerta mb-2">${ico('alerta')}<span>O custo médio destes insumos subiu mais de 5%. Produtos com preço automático já acompanharam; confira os de preço fixado.</span></div>`;
  corpo.append(tabela([
    { titulo: 'Insumo', principal: true, render: a => `<span class="forte">${esc(a.nome)}</span>` },
    { titulo: 'Custo antes', alinhar: 'dir', render: a => esc(brlU(a.custo_antes)) },
    { titulo: 'Custo agora', alinhar: 'dir', render: a => `<span class="forte">${esc(brlU(a.custo_depois))}</span>` },
    { titulo: 'Variação', alinhar: 'dir', render: a => selo(`+${pct(a.variacao_pct, 1)}`, 'perigo') }
  ], altas));
  const prodBox = h('div', { class: 'mt-3', html: carregando('Buscando produtos afetados…') });
  corpo.append(prodBox);
  const fechar = modal({
    titulo: 'Alta de custo', sub: `${altas.length} ${altas.length === 1 ? 'insumo ficou mais caro' : 'insumos ficaram mais caros'}`, largura: 'largo', corpo,
    acoes: [{ rotulo: 'Fechar', valor: null, tipo: 'sec' }, { rotulo: 'Ver produtos e preços', valor: 'produtos' }],
    aoAbrir: async () => {
      try {
        const ft = await ctx.q('ficha_tecnica').select('produto_id').in('insumo_id', altas.map(a => a.insumo_id));
        const ids = [...new Set(ft.map(f => f.produto_id))];
        if (!ids.length) { prodBox.innerHTML = '<p class="nota">Nenhum produto usa estes insumos na ficha técnica.</p>'; return; }
        const prods = await ctx.q('v_produtos').select('*').in('id', ids).order('nome');
        const alvo = p => +(p.margem_alvo_pct ?? ctx.config.margem_padrao_pct ?? 20);
        prodBox.innerHTML = '<h3 class="g-h3">Produtos afetados</h3>';
        prodBox.append(tabela([
          { titulo: 'Produto', principal: true, render: p => `<a class="link forte" href="#/produtos/${p.id}">${esc(p.nome)}</a>` },
          { titulo: 'Custo novo', alinhar: 'dir', render: p => `<span>${esc(brlU(p.custo))}<span class="g-por">/${esc(p.unidade_venda)}</span></span>` },
          { titulo: 'Preço de venda', alinhar: 'dir', render: p => `<span><span class="forte">${esc(brl(p.preco_atual))}</span> <small class="mudo">${p.preco_automatico ? 'automático' : 'fixado'}</small></span>` },
          { titulo: 'Margem real', alinhar: 'dir', render: p => (p.margem_real_pct === null ? '—' : selo(pct(p.margem_real_pct, 1), +p.margem_real_pct < alvo(p) - 0.05 ? 'perigo' : 'ok')) }
        ], prods));
      } catch (e) { prodBox.innerHTML = erroHTML(e); }
    }
  });
  if (await fechar === 'produtos') ctx.ir('produtos');
}
