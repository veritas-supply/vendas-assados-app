/* Encomendas: lista por retirada (Próximas / Hoje / Todas), resumo "Para produzir", nova/editar (salvar_encomenda),
   marcar pronta, entregar (vai para o PDV com a encomenda) e cancelar. */
import { $, $$, h, esc, ico, brl, qtd, num, hora, data, diaSemana, hojeISO, somarDias, paraNumero, toast, modal, confirmar,
  camposHTML, lerCampos, ligarCampos, abas, vazio, carregando, ocupado } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { seloEncomenda, linkWhats, formasAtivas, limitesDia } from '../operacao.js';

export const titulo = 'Encomendas';

export async function render(el, ctx) {
  let produtos = [], formas = [], encs = [], itens = [];
  let aba = ['proximas', 'hoje', 'todas'].includes(ctx.query.get('aba')) ? ctx.query.get('aba') : 'proximas';

  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Pedidos com data de retirada. O sinal recebido entra no caixa e é descontado na entrega.</p>
      <div class="pg-acoes"><button class="btn" type="button" id="e-nova">${ico('mais', 'p')}Nova encomenda</button></div></div>
    <div id="e-produzir"></div>
    <div id="e-abas"></div>
    <div id="e-lista">${carregando('Carregando encomendas…')}</div>`;
  $('#e-nova', el).addEventListener('click', () => editar(null));

  const prodDe = id => produtos.find(p => p.id === id) || { nome: 'Produto removido', unidade_venda: 'un' };
  const itensDe = id => itens.filter(i => i.encomenda_id === id);

  async function carregar() {
    try {
      const desde = limitesDia(somarDias(hojeISO(), -60)).ini;
      const [ps, fs, es] = await Promise.all([
        ctx.q('produtos').select('*').order('ordem').order('nome'),
        formasAtivas(ctx),
        ctx.q('encomendas').select('*').gte('retirada_em', desde).order('retirada_em')
      ]);
      produtos = ps; formas = fs; encs = es;
      itens = encs.length ? await ctx.q('itens_encomenda').select('*').in('encomenda_id', encs.map(e => e.id)).order('id') : [];
      desenharProduzir();
      desenharAbas();
    } catch (e) { $('#e-lista', el).innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; }
  }

  const diaDe = ts => hojeISO(new Date(ts));
  const filtros = {
    proximas: e => ['aberta', 'pronta'].includes(e.status) && diaDe(e.retirada_em) >= hojeISO(),
    hoje: e => diaDe(e.retirada_em) === hojeISO() && e.status !== 'cancelada',
    todas: () => true
  };
  function desenharAbas() {
    const atrasadas = encs.filter(e => ['aberta', 'pronta'].includes(e.status) && diaDe(e.retirada_em) < hojeISO());
    abas($('#e-abas', el), [
      { id: 'proximas', rotulo: 'Próximas', cont: encs.filter(filtros.proximas).length },
      { id: 'hoje', rotulo: 'Hoje', cont: encs.filter(filtros.hoje).length },
      { id: 'todas', rotulo: 'Todas', cont: null }
    ], id => {
      aba = id;
      history.replaceState(null, '', `#/encomendas?aba=${id}`);
      let lista = encs.filter(filtros[id]);
      if (id === 'proximas' && atrasadas.length) lista = [...atrasadas, ...lista];
      if (id === 'todas') lista = [...lista].sort((a, b) => b.retirada_em.localeCompare(a.retirada_em));
      desenharLista(lista);
    }, { inicial: aba });
  }

  function desenharProduzir() {
    const alvo = $('#e-produzir', el);
    const hoje = hojeISO(), amanha = somarDias(hoje, 1);
    const abertas = encs.filter(e => e.status === 'aberta' && [hoje, amanha].includes(diaDe(e.retirada_em)));
    if (!abertas.length) { alvo.innerHTML = ''; return; }
    const ag = new Map();
    for (const e of abertas) for (const i of itensDe(e.id)) {
      const k = i.produto_id;
      if (!ag.has(k)) ag.set(k, { p: prodDe(k), hoje: 0, amanha: 0 });
      ag.get(k)[diaDe(e.retirada_em) === hoje ? 'hoje' : 'amanha'] += +i.quantidade;
    }
    alvo.innerHTML = `<section class="cartao produzir">
      <div class="cartao-topo"><div><h2>${ico('chama')} Para produzir</h2><p class="sub">Encomendas abertas para hoje e amanhã (${abertas.length})</p></div>
        <a class="btn peq sec" href="#/producao">Registrar produção</a></div>
      <div class="produzir-grade">${[...ag.values()].map(x => `<div class="produzir-item"><b>${esc(x.p.nome)}</b>
        <span>${x.hoje ? `<span class="produzir-q">${esc(qtd(x.hoje, x.p.unidade_venda))}</span> hoje` : ''}${x.hoje && x.amanha ? ' · ' : ''}${x.amanha ? `<span class="produzir-q">${esc(qtd(x.amanha, x.p.unidade_venda))}</span> amanhã` : ''}</span>
        ${x.p.controle === 'producao' ? `<small class="${+x.p.estoque_pronto >= x.hoje ? 'ok-t' : 'alerta-t'}">${esc(qtd(x.p.estoque_pronto, x.p.unidade_venda))} pronto agora</small>` : '<small class="mudo">feito na hora</small>'}</div>`).join('')}</div>
    </section>`;
  }

  function cartaoEnc(e) {
    const its = itensDe(e.id);
    const dia = diaDe(e.retirada_em);
    const quando = dia === hojeISO() ? 'Hoje' : dia === somarDias(hojeISO(), 1) ? 'Amanhã' : `${diaSemana(dia)} ${data(dia).slice(0, 5)}`;
    const atrasada = ['aberta', 'pronta'].includes(e.status) && dia < hojeISO();
    const wa = linkWhats(e.telefone, `Olá, ${e.cliente}! Sua encomenda está pronta para retirada.`);
    const falta = Math.max(+e.total_previsto - +e.sinal, 0);
    const aberta = ['aberta', 'pronta'].includes(e.status);
    return `<article class="enc${aberta ? '' : ' fechada'}${atrasada ? ' atrasada' : ''}" data-id="${e.id}">
      <header class="enc-cab">
        <div class="enc-quando"><b>${esc(hora(e.retirada_em))}</b><span>${esc(quando)}</span></div>
        <div class="cresce"><h3 class="corta">${esc(e.cliente)}</h3>
          ${e.telefone ? `<a class="enc-tel" ${wa ? `href="${esc(wa)}" target="_blank" rel="noopener"` : ''}>${ico('whatsapp', 'p')}${esc(e.telefone)}</a>` : '<span class="mudo pequeno">sem telefone</span>'}</div>
        ${atrasada ? '<span class="selo perigo">Atrasada</span>' : seloEncomenda(e.status)}
      </header>
      <ul class="enc-itens">${its.map(i => { const p = prodDe(i.produto_id); return `<li><span><b>${esc(qtd(i.quantidade, p.unidade_venda))}</b> ${esc(p.nome)}${i.observacao ? ` <small>(${esc(i.observacao)})</small>` : ''}</span><span class="mudo">${brl(i.quantidade * i.preco_unitario)}</span></li>`; }).join('') || '<li class="mudo">Sem itens</li>'}</ul>
      ${e.observacao ? `<p class="enc-obs">${ico('info', 'p')}${esc(e.observacao)}</p>` : ''}
      <div class="enc-valores"><span>Total <b>${brl(e.total_previsto)}</b></span>${+e.sinal ? `<span>Sinal <b class="ok-t">${brl(e.sinal)}</b></span><span>Falta <b>${brl(falta)}</b></span>` : '<span class="mudo">sem sinal</span>'}</div>
      ${aberta ? `<footer class="enc-acoes">
        <button class="btn fantasma peq btn-ic" type="button" data-acao="editar" aria-label="Editar" title="Editar">${ico('editar', 'p')}</button>
        <button class="btn fantasma perigo peq btn-ic" type="button" data-acao="cancelar" aria-label="Cancelar encomenda" title="Cancelar encomenda">${ico('fechar', 'p')}</button>
        <span class="esp"></span>
        ${e.status === 'aberta' ? `<button class="btn sec peq" type="button" data-acao="pronta">${ico('ok', 'p')}Pronta</button>` : ''}
        <button class="btn peq" type="button" data-acao="entregar">${ico('sacola', 'p')}Entregar</button>
      </footer>` : (e.venda_id ? `<footer class="enc-acoes"><a class="link" href="#/vendas?dia=${diaDe(e.retirada_em)}">Venda nº ${e.venda_id}</a></footer>` : '')}
    </article>`;
  }

  function desenharLista(lista) {
    const alvo = $('#e-lista', el);
    if (!lista.length) {
      alvo.innerHTML = `<div class="cartao">${vazio(aba === 'hoje' ? 'Nenhuma encomenda para retirar hoje.' : aba === 'proximas' ? 'Nenhuma encomenda agendada.' : 'Nenhuma encomenda nos últimos 60 dias.', { titulo: 'Sem encomendas', icone: 'agenda', acao: '<button class="btn sec" type="button" data-nova>Nova encomenda</button>' })}</div>`;
      return;
    }
    // agrupa por dia
    const grupos = new Map();
    for (const e of lista) { const d = diaDe(e.retirada_em); if (!grupos.has(d)) grupos.set(d, []); grupos.get(d).push(e); }
    alvo.innerHTML = [...grupos].map(([d, es]) => {
      const rot = d === hojeISO() ? 'Hoje' : d === somarDias(hojeISO(), 1) ? 'Amanhã' : `${diaSemana(d)} ${data(d)}`;
      const tot = es.filter(e => e.status !== 'cancelada').reduce((a, e) => a + +e.total_previsto, 0);
      return `<div class="divisor">${esc(rot)} · ${es.length} · ${brl(tot)}</div><div class="enc-grade">${es.map(cartaoEnc).join('')}</div>`;
    }).join('');
  }

  $('#e-lista', el).addEventListener('click', async ev => {
    if (ev.target.closest('[data-nova]')) return editar(null);
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const e = encs.find(x => x.id === +b.closest('[data-id]').dataset.id); if (!e) return;
    try {
      if (b.dataset.acao === 'editar') editar(e);
      else if (b.dataset.acao === 'entregar') ctx.ir(`vender?encomenda=${e.id}`);
      else if (b.dataset.acao === 'pronta') {
        await ocupado(b, ctx.q('encomendas').update({ status: 'pronta' }).eq('id', e.id));
        toast(`Encomenda de ${e.cliente} pronta.`); carregar();
      } else if (b.dataset.acao === 'cancelar') {
        const msg = +e.sinal > 0 ? `Cancelar a encomenda de ${e.cliente}? O sinal de ${brl(e.sinal)} não é devolvido automaticamente: se for devolver em dinheiro, lance uma sangria no caixa.` : `Cancelar a encomenda de ${e.cliente}?`;
        if (!await confirmar(msg, { titulo: 'Cancelar encomenda', perigo: true, sim: 'Cancelar encomenda' })) return;
        await ctx.q('encomendas').update({ status: 'cancelada' }).eq('id', e.id);
        toast('Encomenda cancelada.'); carregar();
      }
    } catch (err) { toast(mensagemErro(err), 'erro'); }
  });

  // ---------------------------------------------------------------- formulário
  async function editar(e) {
    const ativos = produtos.filter(p => p.ativo || (e && itensDe(e.id).some(i => i.produto_id === p.id)));
    if (!ativos.length) { toast('Cadastre produtos antes de criar encomendas.', 'erro'); return; }
    const amanha13 = new Date(`${somarDias(hojeISO(), 1)}T13:00:00-03:00`).toISOString();
    const campos = [
      { nome: 'cliente', rotulo: 'Cliente', obrigatorio: true, maxlength: 80, placeholder: 'Nome de quem vai retirar' },
      { nome: 'telefone', rotulo: 'Telefone (WhatsApp)', tipo: 'tel', placeholder: '(11) 99999-0000' },
      { nome: 'retirada_em', rotulo: 'Retirada', tipo: 'datetime', obrigatorio: true, largura: 'inteira' }
    ];
    const campos2 = [
      { nome: 'sinal', rotulo: 'Sinal recebido', tipo: 'money', ajuda: 'Opcional. Entra no caixa aberto agora.' },
      { nome: 'sinal_forma_id', rotulo: 'Forma do sinal', tipo: 'select', vazio: '—', opcoes: formas.map(f => [f.id, f.nome]),
        validar: (v, t) => (+t.sinal > 0 && !v ? 'Informe a forma do sinal.' : null) },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', largura: 'inteira', maxlength: 300, placeholder: 'Ex.: bem passado, cortar em pedaços' }
    ];
    const v0 = e ? { ...e } : { retirada_em: amanha13, sinal: null };
    let linhas = e ? itensDe(e.id).map(i => ({ produto_id: i.produto_id, quantidade: +i.quantidade, preco_unitario: +i.preco_unitario, observacao: i.observacao || '' }))
      : [{ produto_id: ativos[0].id, quantidade: 1, preco_unitario: +ativos[0].preco_venda, observacao: '' }];

    const form = h('form', { class: 'form-grade enc-form', novalidate: true, autocomplete: 'off', id: 'enc-f' });
    form.innerHTML = camposHTML(campos, v0, 'encf1')
      + `<div class="inteira"><div class="enc-itens-cab"><span class="rotulo">Itens</span><span class="mudo pequeno" id="enc-total"></span></div><div id="enc-linhas" class="enc-linhas"></div>
        <button type="button" class="btn sec peq mt-1" id="enc-add">${ico('mais', 'p')}Adicionar item</button></div>`
      + camposHTML(campos2, v0, 'encf2') + '<div class="aviso perigo inteira" data-erro-geral hidden></div>';
    const opcoes = ativos.map(p => `<option value="${p.id}">${esc(p.nome)} · ${brl(p.preco_venda)}/${p.unidade_venda}</option>`).join('');
    const fmt = (n, c) => (n === null || n === undefined || n === '' ? '' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c, useGrouping: false }).format(n));

    function desenharLinhas() {
      const alvo = $('#enc-linhas', form);
      alvo.innerHTML = linhas.map((l, k) => {
        const p = prodDe(l.produto_id);
        return `<div class="enc-linha" data-k="${k}">
          <select class="entrada" data-c="produto_id" aria-label="Produto">${opcoes}</select>
          <div class="com-afixo tem-suf"><input class="entrada num" inputmode="decimal" data-c="quantidade" value="${fmt(l.quantidade, p.unidade_venda === 'kg' ? 3 : 0)}" aria-label="Quantidade"><span class="afixo suf">${p.unidade_venda}</span></div>
          <div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input class="entrada num" inputmode="decimal" data-c="preco_unitario" value="${fmt(l.preco_unitario, 2)}" aria-label="Preço unitário"></div>
          <button type="button" class="btn fantasma perigo btn-ic" data-tirar aria-label="Remover item" ${linhas.length < 2 ? 'disabled' : ''}>${ico('lixo', 'p')}</button>
          <input class="entrada enc-linha-obs" data-c="observacao" value="${esc(l.observacao)}" placeholder="Obs. do item (opcional)" aria-label="Observação do item">
        </div>`;
      }).join('');
      $$('.enc-linha', alvo).forEach((d, k) => { $('select', d).value = linhas[k].produto_id; });
      somar();
    }
    function somar() {
      const t = linhas.reduce((a, l) => a + (+l.quantidade || 0) * (+l.preco_unitario || 0), 0);
      $('#enc-total', form).textContent = `Total previsto ${brl(t)}`;
    }
    form.addEventListener('input', ev => {
      const c = ev.target.dataset.c; if (!c) return;
      const l = linhas[+ev.target.closest('[data-k]').dataset.k];
      if (c === 'produto_id') { l.produto_id = +ev.target.value; l.preco_unitario = +prodDe(l.produto_id).preco_venda; desenharLinhas(); return; }
      l[c] = c === 'observacao' ? ev.target.value : paraNumero(ev.target.value);
      somar();
    });
    form.addEventListener('change', ev => { if (ev.target.dataset.c === 'produto_id') { /* já tratado no input */ } });
    form.addEventListener('click', ev => {
      if (ev.target.closest('#enc-add')) {
        const ultimo = linhas.at(-1);
        const prox = ativos.find(p => !linhas.some(l => l.produto_id === p.id)) || ativos[0];
        linhas.push({ produto_id: prox.id, quantidade: 1, preco_unitario: +prox.preco_venda, observacao: '' });
        void ultimo; desenharLinhas();
        $$('.enc-linha select', form).at(-1)?.focus();
      }
      const t = ev.target.closest('[data-tirar]');
      if (t) { linhas.splice(+t.closest('[data-k]').dataset.k, 1); desenharLinhas(); }
    });

    const r = await modal({
      titulo: e ? `Editar encomenda nº ${e.id}` : 'Nova encomenda', largura: 'largo', corpo: form,
      acoes: [{ rotulo: 'Cancelar', valor: null, tipo: 'sec' }, { rotulo: e ? 'Salvar' : 'Criar encomenda', tipo: 'primario', aoClicar: async () => {
        const geral = $('[data-erro-geral]', form); geral.hidden = true;
        const a = lerCampos(form, campos), b = lerCampos(form, campos2);
        const erros = { ...a.erros, ...b.erros };
        $$('.campo .erro', form).forEach(x => { x.hidden = true; x.textContent = ''; });
        $$('[aria-invalid]', form).forEach(x => x.removeAttribute('aria-invalid'));
        for (const [nome, msg] of Object.entries(erros)) {
          const caixa = form.querySelector(`[data-campo="${nome}"]`);
          const er = caixa && $('.erro', caixa);
          if (er) { er.textContent = msg; er.hidden = false; }
          caixa?.querySelector('input,select,textarea')?.setAttribute('aria-invalid', 'true');
        }
        if (Object.keys(erros).length) { form.querySelector('[aria-invalid=true]')?.focus(); return false; }
        const its = linhas.filter(l => l.produto_id);
        if (!its.length || its.some(l => !(+l.quantidade > 0))) { geral.textContent = 'Informe a quantidade de cada item.'; geral.hidden = false; return false; }
        const payload = { ...a.valores, ...b.valores, itens: its.map(l => ({ produto_id: l.produto_id, quantidade: +l.quantidade, preco_unitario: l.preco_unitario ?? null, observacao: l.observacao || null })) };
        if (!(+payload.sinal > 0)) { payload.sinal = 0; payload.sinal_forma_id = null; }
        if (e) payload.id = e.id;
        try { return await ctx.rpc('salvar_encomenda', { p: payload }); }
        catch (err) { geral.textContent = mensagemErro(err); geral.hidden = false; return false; }
      } }],
      aoAbrir: () => { ligarCampos(form, [...campos, ...campos2]); desenharLinhas(); $('[name=cliente]', form)?.focus(); }
    });
    if (r) { toast(e ? 'Encomenda atualizada.' : `Encomenda nº ${r} criada.`); carregar(); }
  }

  await carregar();
  if (ctx.query.get('nova')) { history.replaceState(null, '', '#/encomendas'); editar(null); }
}
