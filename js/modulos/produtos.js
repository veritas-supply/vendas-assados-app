/* Produtos e preços: cadastro, ficha técnica, simulador de preço e ordem no PDV.
   Rotas: #/produtos · #/produtos/<id>
   Regras (contrato): ficha por 1 un (produto un) ou por 1 kg CRU (produto kg; custo por kg vendido = custo ÷ rendimento).
   Preço sugerido = custo ÷ (1 − (fixas + impostos + taxa + margem)/100), arredondado conforme configuracoes.arredondamento. */
import { $, $$, h, esc, ico, selo, brl, num, pct, qtd, hojeISO, paraNumero, toast, modal, confirmar, formulario, tabela,
  carregando, vazio, kpi, ocupado, debounce } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { categorias, erroHTML, brlU, encargos, sugerido, inicioMes, fimMes, nomeMes } from '../gestao.js';

export const titulo = 'Produtos e preços';

const CORES = [['', 'Automática'], ['var(--g1)', 'Vinho'], ['var(--g2)', 'Âmbar'], ['var(--g3)', 'Oliva'], ['var(--g4)', 'Terracota'], ['var(--g5)', 'Ardósia'], ['var(--g6)', 'Areia']];
const corSegura = c => (c && /^(var\(--g[1-6]\)|#[0-9a-f]{3,8})$/i.test(c) ? c : '');
const UN = { un: 'Unidade', kg: 'Quilo' };
const alvoDe = (p, cfg) => +(p.margem_alvo_pct ?? cfg.margem_padrao_pct ?? 20);
const seloControle = p => (p.controle === 'producao' ? selo('Lote', 'info') : selo('Na venda', ''));
const r2 = n => Math.round((+n || 0) * 100) / 100;

function seloMargem(p, cfg) {
  if (!(+p.custo > 0)) return selo('Sem ficha', 'alerta');
  if (p.margem_real_pct === null || p.margem_real_pct === undefined) return selo('Sem preço', 'alerta');
  return selo(pct(p.margem_real_pct, 1), +p.margem_real_pct < alvoDe(p, cfg) ? 'perigo' : 'ok');
}

// ------------------------------------------------------------------ cadastro (novo e editar)
async function editarProduto(ctx, p, cats) {
  const cfg = ctx.config;
  const campos = [
    { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 60, largura: 'inteira', placeholder: 'Ex.: Frango assado, Farofa, Coca-Cola lata' },
    { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', opcoes: cats, vazio: 'Sem categoria', ajuda: 'Agrupa os botões na tela de venda.' },
    { nome: 'unidade_venda', rotulo: 'Vende por', tipo: 'select', obrigatorio: true, opcoes: [['un', 'Unidade'], ['kg', 'Quilo (no peso)']],
      ajuda: 'Unidade: frango inteiro, porção, lata. Quilo: o PDV pede o peso e a ficha técnica é por 1 kg de carne crua.' },
    { nome: 'controle', rotulo: 'Controle de estoque', tipo: 'select', obrigatorio: true, largura: 'inteira',
      opcoes: [['producao', 'Produzido em lote (assados): registra a produção e a venda baixa o pronto'], ['venda', 'Baixa na venda (acompanhamentos, bebidas): a venda já consome os insumos da ficha']] },
    { nome: 'rendimento_pct', rotulo: 'Rendimento', tipo: 'number', sufixo: '%', min: 1, max: 100, visivel: v => v.unidade_venda === 'kg',
      ajuda: 'Quanto 1 kg cru vira depois de assado. Frango ~70%, costela ~60%. Ajusta-se sozinho com as produções pesadas.',
      validar: (v, t) => (t.unidade_venda === 'kg' && !(v > 0) ? 'Informe o rendimento (ex.: 70).' : null) },
    { nome: 'preco_venda', rotulo: 'Preço de venda', tipo: 'money', min: 0, ajuda: 'Por unidade ou por kg. Dá para calcular no simulador depois.' },
    { nome: 'margem_alvo_pct', rotulo: 'Margem-alvo', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 99, placeholder: `Padrão: ${num(cfg.margem_padrao_pct ?? 20, 0)}%`,
      ajuda: 'Lucro desejado sobre o preço. Vazio = padrão das Configurações.' },
    { nome: 'cor', rotulo: 'Cor do botão no PDV', tipo: 'select', opcoes: CORES.slice(1), vazio: 'Automática' },
    { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', linhas: 2, maxlength: 300, placeholder: 'Opcional. Ex.: acompanha farofa' },
    { nome: 'ativo', rotulo: 'Ativo (aparece na tela de venda)', tipo: 'checkbox', largura: 'inteira' }
  ];
  const base = p ? { ...p, cor: corSegura(p.cor) } : { unidade_venda: 'un', controle: 'producao', rendimento_pct: 70, preco_venda: 0, cor: '', ativo: true };
  return formulario(campos, base, {
    titulo: p ? 'Editar produto' : 'Novo produto', largura: 'largo',
    sub: p ? '' : 'Depois de salvar, monte a ficha técnica para o sistema calcular o custo e o preço sugerido.',
    aoSalvar: async v => {
      const dados = { ...v, cor: v.cor || null, rendimento_pct: v.unidade_venda === 'kg' ? v.rendimento_pct : 100, preco_venda: v.preco_venda ?? 0 };
      if (p) { await ctx.q('produtos').update(dados).eq('id', p.id); return; }
      const ultima = await ctx.q('produtos').select('ordem').order('ordem', { ascending: false }).limit(1);
      const [n] = await ctx.q('produtos').insert({ ...dados, ordem: (ultima[0]?.ordem ?? 0) + 1 }).select('id');
      return { id: n.id };
    }
  });
}

// ==================================================================== Lista
export async function render(el, ctx) {
  el.classList.add('g-tela');
  if (ctx.params[0]) return detalhe(el, ctx, Number(ctx.params[0]));
  const cfg = ctx.config;
  let prods = [], cats = [], catsTodas = [], busca = '', inativos = false;
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Custo pela ficha técnica, margem real e preço sugerido de cada produto.</p>
      <div class="pg-acoes"><button class="btn sec" type="button" id="p-ordem">${ico('arrastar', 'p')}Ordem no PDV</button>
      <button class="btn" type="button" id="p-novo">${ico('mais', 'p')}Novo produto</button></div></div>
    <div class="kpis" id="p-kpis"></div>
    <div class="g-filtros g-filtros-solto">
      <div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Buscar produto" aria-label="Buscar produto" id="p-busca"></div>
      <button type="button" class="chip" aria-pressed="false" id="p-inativos">Mostrar inativos</button>
    </div>
    <div id="p-lista">${carregando()}</div>`;

  async function carregar() {
    try {
      [prods, catsTodas] = await Promise.all([
        ctx.q('v_produtos').select('*').order('ordem').order('nome'),
        ctx.q('categorias').select('id,nome,ordem,ativo').eq('tipo', 'produto').order('ordem').order('nome')
      ]);
      cats = catsTodas.filter(c => c.ativo).map(c => ({ valor: c.id, rotulo: c.nome }));
      kpis(); desenhar();
    } catch (e) { $('#p-lista', el).innerHTML = erroHTML(e); }
  }
  function kpis() {
    const at = prods.filter(p => p.ativo);
    const comPreco = at.filter(p => +p.preco_venda > 0 && +p.custo > 0);
    const abaixo = comPreco.filter(p => +p.margem_real_pct < alvoDe(p, cfg));
    const semFicha = at.filter(p => !(+p.custo > 0));
    const fat = comPreco.reduce((a, p) => a + +p.preco_venda, 0);
    const media = fat ? comPreco.reduce((a, p) => a + +p.margem_real_pct * +p.preco_venda, 0) / fat : null;
    $('#p-kpis', el).innerHTML = [
      kpi({ rotulo: 'Produtos ativos', valor: String(at.length), sub: `${at.filter(p => p.controle === 'producao').length} em lote · ${at.filter(p => p.controle === 'venda').length} na venda` }),
      kpi({ rotulo: 'Abaixo da margem-alvo', valor: String(abaixo.length), sub: abaixo.length ? esc(abaixo.slice(0, 3).map(p => p.nome).join(', ')) : 'Todos dentro do alvo' }),
      kpi({ rotulo: 'Sem ficha técnica', valor: String(semFicha.length), sub: semFicha.length ? 'Custo desconhecido' : 'Todos com custo' }),
      kpi({ rotulo: 'Margem real média', valor: media === null ? '—' : pct(media, 1), sub: `Alvo padrão ${pct(cfg.margem_padrao_pct ?? 20, 0)}`, destaque: true })
    ].join('');
  }
  function desenhar() {
    const t = busca.trim().toLowerCase();
    const vis = prods.filter(p => (inativos || p.ativo) && (!t || p.nome.toLowerCase().includes(t)));
    const lista = $('#p-lista', el);
    if (!prods.length) {
      lista.innerHTML = `<div class="cartao">${vazio('Cadastre o frango assado, a costela, os acompanhamentos e as bebidas que você vende.', { titulo: 'Nenhum produto ainda', icone: 'etiqueta', acao: `<button class="btn" type="button" data-novo2>${ico('mais', 'p')}Novo produto</button>` })}</div>`;
      $('[data-novo2]', lista).addEventListener('click', novo);
      return;
    }
    if (!vis.length) { lista.innerHTML = `<div class="cartao">${vazio('Nenhum produto com esse filtro.', { icone: 'busca' })}</div>`; return; }
    const grupos = [...catsTodas.map(c => ({ id: c.id, nome: c.nome })), { id: null, nome: 'Sem categoria' }]
      .map(g => ({ ...g, itens: vis.filter(p => (p.categoria_id ?? null) === g.id || (g.id === null && !catsTodas.some(c => c.id === p.categoria_id))) }))
      .filter(g => g.itens.length);
    lista.replaceChildren(...grupos.map(g => {
      const c = h('section', { class: 'cartao justo g-grupo' });
      c.innerHTML = `<div class="cartao-topo"><div><h2>${esc(g.nome)}</h2></div><span class="selo sem-ponto">${g.itens.length}</span></div>`;
      c.append(tabela([
        { titulo: 'Produto', principal: true, render: p => `<span class="g-prod-nome"><i class="g-cor" style="background:${corSegura(p.cor) || 'var(--c-neutro)'}"></i><span><span class="forte">${esc(p.nome)}</span>${p.ativo ? '' : ' ' + selo('Inativo')}${p.descricao ? `<small>${esc(p.descricao)}</small>` : ''}</span></span>` },
        { titulo: 'Vende por', render: p => esc(UN[p.unidade_venda] || p.unidade_venda) },
        { titulo: 'Controle', render: seloControle },
        { titulo: 'Custo', alinhar: 'dir', render: p => (+p.custo > 0 ? `${esc(brlU(p.custo))}<span class="g-por">/${p.unidade_venda}</span>` : '<span class="mudo">—</span>') },
        { titulo: 'Preço', alinhar: 'dir', render: p => `<span class="forte">${esc(brl(p.preco_venda))}</span>` },
        { titulo: 'Margem real', alinhar: 'dir', render: p => seloMargem(p, cfg) },
        { titulo: 'Sugerido', alinhar: 'dir', render: p => (+p.custo > 0 && p.preco_sugerido !== null
          ? `<span class="${+p.preco_sugerido > +p.preco_venda + 0.009 ? 'alerta-t forte' : ''}">${esc(brl(p.preco_sugerido))}</span><small>margem ${esc(pct(alvoDe(p, cfg), 0))}</small>` : '<span class="mudo">—</span>') }
      ], g.itens, { aoClicar: p => ctx.ir(`produtos/${p.id}`) }));
      return c;
    }));
  }
  async function novo() {
    const r = await editarProduto(ctx, null, cats);
    if (r) { toast('Produto cadastrado. Agora monte a ficha técnica.'); ctx.ir(`produtos/${r.id}`); }
  }
  $('#p-novo', el).addEventListener('click', novo);
  $('#p-busca', el).addEventListener('input', debounce(e => { busca = e.target.value; desenhar(); }, 150));
  $('#p-inativos', el).addEventListener('click', e => { inativos = !inativos; e.currentTarget.setAttribute('aria-pressed', inativos); desenhar(); });
  $('#p-ordem', el).addEventListener('click', async () => { if (await reordenar(ctx, prods, catsTodas)) carregar(); });
  carregar();
}

// ------------------------------------------------------------------ ordem no PDV
async function reordenar(ctx, prods, cats) {
  const ordCat = new Map(cats.map((c, i) => [c.id, i]));
  let lista = prods.filter(p => p.ativo).sort((a, b) => (ordCat.get(a.categoria_id) ?? 999) - (ordCat.get(b.categoria_id) ?? 999) || a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
  const corpo = h('ol', { class: 'g-ordem' });
  const desenhar = foco => {
    corpo.innerHTML = lista.map((p, i) => `<li><span class="g-ordem-n">${i + 1}</span><i class="g-cor" style="background:${corSegura(p.cor) || 'var(--c-neutro)'}"></i>
      <span class="cresce"><span class="forte">${esc(p.nome)}</span><small>${esc(p.categoria_nome || 'Sem categoria')}</small></span>
      <button type="button" class="btn sec btn-ic peq" data-m="-1" data-i="${i}" aria-label="Subir ${esc(p.nome)}"${i === 0 ? ' disabled' : ''}>${ico('cima', 'p')}</button>
      <button type="button" class="btn sec btn-ic peq" data-m="1" data-i="${i}" aria-label="Descer ${esc(p.nome)}"${i === lista.length - 1 ? ' disabled' : ''}>${ico('baixo', 'p')}</button></li>`).join('');
    if (foco) $(`[data-i="${foco.i}"][data-m="${foco.m}"]`, corpo)?.focus();
  };
  corpo.addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const i = +b.dataset.i, j = i + +b.dataset.m;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    desenhar({ i: j, m: b.dataset.m });
  });
  desenhar();
  return modal({
    titulo: 'Ordem na tela de venda', sub: 'Os botões aparecem nesta ordem, dentro de cada categoria.', corpo,
    acoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Salvar ordem', aoClicar: async () => {
      const mudou = lista.map((p, i) => ({ p, ordem: i + 1 })).filter(x => x.p.ordem !== x.ordem);
      for (const x of mudou) await ctx.q('produtos').update({ ordem: x.ordem }).eq('id', x.p.id);
      toast(mudou.length ? 'Ordem salva.' : 'Nada mudou.');
      return true;
    } }]
  });
}

// ==================================================================== Detalhe: ficha técnica, resumo e simulador
async function detalhe(el, ctx, id) {
  const cfg = ctx.config;
  el.innerHTML = carregando();
  let p, ficha, insumos, cats, fixasMes;
  const mes = inicioMes(hojeISO());
  async function ler() {
    [p, ficha, insumos, cats, fixasMes] = await Promise.all([
      ctx.q('v_produtos').select('*').eq('id', id).maybeSingle(),
      ctx.q('ficha_tecnica').select('*').eq('produto_id', id).order('id'),
      ctx.q('insumos').select('id,nome,unidade,custo_medio,ativo').order('nome'),
      categorias(ctx, 'produto'),
      ctx.q('despesas').select('valor').eq('tipo', 'fixa').gte('data', mes).lte('data', fimMes(mes)).then(l => l.reduce((a, d) => a + +d.valor, 0))
    ]);
  }
  try { await ler(); } catch (e) { el.innerHTML = erroHTML(e); return; }
  if (!p) { el.innerHTML = `<div class="cartao">${vazio('Este produto não existe mais.', { titulo: 'Não encontrado', acao: '<a class="btn sec" href="#/produtos">Voltar</a>' })}</div>`; return; }

  el.innerHTML = `<a class="link g-volta" href="#/produtos">${ico('esquerda', 'p')}Produtos e preços</a>
    <div class="pg-cab g-prod-cab" id="pd-cab"></div>
    <div class="grade">
      <section class="cartao justo c8" id="pd-ficha"></section>
      <section class="cartao c4" id="pd-resumo"></section>
      <section class="cartao c12" id="pd-sim"></section>
    </div>`;
  const insPorId = () => new Map(insumos.map(i => [i.id, i]));
  const un = () => p.unidade_venda;
  const porTxt = () => (un() === 'kg' ? 'por 1 kg de carne crua' : 'por 1 unidade');

  function cabecalho() {
    ctx.titulo(p.nome);
    $('#pd-cab', el).innerHTML = `<div class="g-prod-tit"><i class="g-cor g" style="background:${corSegura(p.cor) || 'var(--c-neutro)'}"></i>
        <div><h2>${esc(p.nome)}</h2><div class="linha mt-1">${selo(UN[un()], '')}${seloControle(p)}${p.categoria_nome ? selo(p.categoria_nome, 'sem-ponto') : ''}${p.ativo ? '' : selo('Inativo', 'alerta')}</div></div></div>
      <div class="pg-acoes"><button class="btn sec" type="button" id="pd-ed">${ico('editar', 'p')}Editar</button>
        <button class="btn fantasma perigo" type="button" id="pd-ex">${ico('lixo', 'p')}Excluir</button></div>`;
    $('#pd-ed', el).addEventListener('click', async () => { if (await editarProduto(ctx, p, cats)) { toast('Alterações salvas.'); await atualizar(); } });
    $('#pd-ex', el).addEventListener('click', async () => {
      if (!await confirmar(`Excluir "${p.nome}" e a ficha técnica dele? Se o produto já foi vendido, não dá para excluir: desative-o.`, { titulo: 'Excluir produto', perigo: true, sim: 'Excluir' })) return;
      try { await ctx.q('produtos').delete().eq('id', p.id); toast('Produto excluído.'); ctx.ir('produtos'); }
      catch (e) { toast(mensagemErro(e), 'erro'); }
    });
  }

  // ---------------------------------------------------------------- ficha técnica
  function desenharFicha() {
    const mapa = insPorId();
    const linhas = ficha.map(f => { const i = mapa.get(f.insumo_id) || {}; return { ...f, nome: i.nome || '(excluído)', unidade: i.unidade || 'un', custo_unit: +i.custo_medio || 0, custo_linha: +f.quantidade * (+i.custo_medio || 0) }; });
    const total = linhas.reduce((a, l) => a + l.custo_linha, 0);
    const box = $('#pd-ficha', el);
    box.innerHTML = `<div class="cartao-topo"><div><h2>Ficha técnica</h2><p class="sub">O que vai em cada produto, <b>${porTxt()}</b>.${p.controle === 'venda' ? ' A venda consome estes insumos na hora.' : ' A produção consome estes insumos.'}</p></div>
      <div class="cartao-acoes"><button class="btn peq" type="button" id="pd-add">${ico('mais', 'p')}Adicionar insumo</button></div></div><div class="lista"></div>`;
    const tab = tabela([
      { titulo: 'Insumo', principal: true, render: l => `<span class="forte">${esc(l.nome)}</span>` },
      { titulo: un() === 'kg' ? 'Qtd. por kg cru' : 'Qtd. por unidade', alinhar: 'dir', render: l => esc(qtd(l.quantidade, l.unidade)) },
      { titulo: 'Custo do insumo', alinhar: 'dir', render: l => `${esc(brlU(l.custo_unit))}<span class="g-por">/${esc(l.unidade)}</span>` },
      { titulo: 'Custo na ficha', alinhar: 'dir', render: l => `<span class="forte">${esc(brlU(l.custo_linha))}</span>` },
      { titulo: '', classe: 'acoes', alinhar: 'dir', render: () => `<div class="acoes-linha"><button class="btn fantasma btn-ic peq" type="button" data-ed aria-label="Editar quantidade" title="Editar quantidade">${ico('editar', 'p')}</button>
        <button class="btn fantasma perigo btn-ic peq" type="button" data-ex aria-label="Remover da ficha" title="Remover da ficha">${ico('lixo', 'p')}</button></div>` }
    ], linhas, {
      vazio: 'Ficha vazia: sem ela o custo fica zero. Adicione os insumos que vão em cada produto.',
      aoClicar: l => linhaFicha(l),
      rodape: linhas.length ? [un() === 'kg' ? 'Custo de 1 kg cru' : 'Custo por unidade', '', '', `<span class="forte">${esc(brlU(total))}</span>`, ''] : null
    });
    $$('tbody tr', tab).forEach((tr, i) => {
      $('[data-ed]', tr)?.addEventListener('click', () => linhaFicha(linhas[i]));
      $('[data-ex]', tr)?.addEventListener('click', () => removerLinha(linhas[i]));
    });
    $('.lista', box).append(tab);
    if (un() === 'kg' && linhas.length) {
      const rend = +p.rendimento_pct || 100;
      $('.lista', box).insertAdjacentHTML('beforeend', `<div class="g-rend"><span>${ico('balanca', 'p')}1 kg cru custa <b>${esc(brlU(total))}</b> e rende <b>${esc(pct(rend, 0))}</b> depois de assado</span>
        <span>Custo por kg vendido: <b class="marca-t">${esc(brlU(total / (rend / 100)))}</b></span></div>`);
    }
    $('#pd-add', el).addEventListener('click', () => linhaFicha(null));
  }

  function linhaFicha(l) {
    const usados = new Set(ficha.map(f => f.insumo_id));
    const ops = insumos.filter(i => (i.ativo && !usados.has(i.id)) || i.id === l?.insumo_id);
    if (!l && !ops.length) return toast('Todos os insumos ativos já estão na ficha. Cadastre mais em Estoque.', 'info');
    const mapa = insPorId();
    const form = h('form', { class: 'form-grade', novalidate: true, autocomplete: 'off' });
    form.innerHTML = `<div class="campo inteira"><label for="ft-ins">Insumo</label><select id="ft-ins" class="entrada"${l ? ' disabled' : ''}>${l ? '' : '<option value="">Escolha…</option>'}
        ${ops.map(i => `<option value="${i.id}"${i.id === l?.insumo_id ? ' selected' : ''}>${esc(i.nome)} (${esc(i.unidade)})</option>`).join('')}</select></div>
      <div class="campo inteira"><label for="ft-q">Quantidade ${porTxt()}</label>
        <div class="com-afixo tem-suf"><input id="ft-q" class="entrada num" inputmode="decimal" value="${l ? String(+l.quantidade).replace('.', ',') : ''}" placeholder="0"><span class="afixo suf" id="ft-un">un</span></div>
        <span class="ajuda" id="ft-aj"></span></div>
      <div class="aviso perigo inteira" id="ft-erro" hidden></div>`;
    const ler = () => ({ ins: mapa.get(Number($('#ft-ins', form).value)), q: paraNumero($('#ft-q', form).value) });
    const atualizar = () => {
      const { ins, q } = ler();
      $('#ft-un', form).textContent = ins?.unidade || '';
      $('#ft-aj', form).innerHTML = !ins ? (un() === 'kg' ? 'Ex.: 0,030 kg de tempero para cada 1 kg de costela crua.' : 'Ex.: 1 un de frango cru, 0,050 kg de tempero, 1 embalagem.')
        : `Custo do insumo: ${esc(brlU(ins.custo_medio))}/${esc(ins.unidade)} · nesta ficha: <b>${esc(brlU((q || 0) * +ins.custo_medio))}</b>`
          + (ins.unidade === 'g' || ins.unidade === 'ml' ? ' · atenção: a unidade é ' + esc(ins.unidade) : '');
    };
    form.addEventListener('input', atualizar); form.addEventListener('change', atualizar);
    atualizar();
    return modal({
      titulo: l ? `Quantidade de ${l.nome}` : 'Adicionar insumo à ficha', sub: p.nome, corpo: form, largura: 'estreito',
      acoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Salvar', aoClicar: async () => {
        const { ins, q } = ler(), erro = $('#ft-erro', form);
        erro.hidden = true;
        if (!ins) { erro.textContent = 'Escolha o insumo.'; erro.hidden = false; return false; }
        if (!(q > 0)) { erro.textContent = 'Informe uma quantidade maior que zero.'; erro.hidden = false; $('#ft-q', form).focus(); return false; }
        if (l) await ctx.q('ficha_tecnica').update({ quantidade: q }).eq('id', l.id);
        else await ctx.q('ficha_tecnica').insert({ produto_id: p.id, insumo_id: ins.id, quantidade: q });
        toast(l ? 'Quantidade atualizada.' : `${ins.nome} incluído na ficha.`);
        await atualizarTudo();
      } }]
    });
  }
  async function removerLinha(l) {
    if (!await confirmar(`Tirar "${l.nome}" da ficha de ${p.nome}?`, { titulo: 'Remover da ficha', perigo: true, sim: 'Remover' })) return;
    try { await ctx.q('ficha_tecnica').delete().eq('id', l.id); toast('Removido da ficha.'); await atualizarTudo(); }
    catch (e) { toast(mensagemErro(e), 'erro'); }
  }

  // ---------------------------------------------------------------- resumo
  function desenharResumo() {
    const alvo = alvoDe(p, cfg);
    $('#pd-resumo', el).innerHTML = `<div class="cartao-topo"><div><h2>Preço hoje</h2><p class="sub">Calculado com o custo médio atual dos insumos.</p></div></div>
      <div class="g-preco-atual"><span>Preço de venda</span><b>${esc(brl(p.preco_venda))}</b><small>por ${un() === 'kg' ? 'kg' : 'unidade'}</small></div>
      <dl class="lista-def">
        <dt>Custo ${un() === 'kg' ? 'por kg vendido' : 'por unidade'}</dt><dd>${+p.custo > 0 ? esc(brlU(p.custo)) : '<span class="alerta-t">sem ficha</span>'}</dd>
        <dt>Margem real</dt><dd>${seloMargem(p, cfg)}</dd>
        <dt>Margem-alvo</dt><dd>${esc(pct(alvo, 0))}${p.margem_alvo_pct === null || p.margem_alvo_pct === undefined ? ' <small class="mudo">(padrão)</small>' : ''}</dd>
        <dt>Preço sugerido</dt><dd class="marca-t">${+p.custo > 0 && p.preco_sugerido !== null ? esc(brl(p.preco_sugerido)) : '—'}</dd>
        ${un() === 'kg' ? `<dt>Rendimento</dt><dd>${esc(pct(p.rendimento_pct, 0))}</dd>` : ''}
        ${p.controle === 'producao' ? `<dt>Pronto em estoque</dt><dd>${esc(qtd(p.estoque_pronto, un()))}</dd>` : ''}
      </dl>
      ${+p.custo > 0 && +p.margem_real_pct < alvo ? `<div class="aviso alerta mt-2">${ico('alerta')}<span>A margem real está abaixo do alvo. Use o simulador abaixo para ajustar o preço.</span></div>` : ''}`;
  }

  // ---------------------------------------------------------------- simulador
  function desenharSim() {
    const box = $('#pd-sim', el);
    const custo = +p.custo || 0;
    const enc = encargos(cfg);
    const und = un() === 'kg' ? 'kg' : 'un';
    box.innerHTML = `<div class="cartao-topo"><div><h2>Simulador de preço</h2><p class="sub">Mexa na margem ou digite um preço e veja o lucro, o markup e quantas vendas pagam as despesas fixas.</p></div></div>`;
    if (!(custo > 0)) { box.insertAdjacentHTML('beforeend', `<div class="aviso info">${ico('info')}<span>Monte a ficha técnica acima para o simulador saber o custo do produto.</span></div>`); return; }
    const m0 = Math.max(0, Math.min(60, Math.round(alvoDe(p, cfg))));
    box.insertAdjacentHTML('beforeend', `<div class="g-sim">
      <div class="g-sim-ctrl">
        <label class="g-sim-rot" for="sim-m">Margem de lucro desejada <b id="sim-mv">${pct(m0, 0)}</b></label>
        <input type="range" id="sim-m" min="0" max="60" step="1" value="${m0}" class="g-range" aria-describedby="sim-mv">
        <div class="g-range-esc" aria-hidden="true"><span>0%</span><span>20%</span><span>40%</span><span>60%</span></div>
        <div class="campo mt-2"><label for="sim-p">Preço a testar</label>
          <div class="com-afixo tem-pre tem-suf"><span class="afixo pre">R$</span><input id="sim-p" class="entrada num g-sim-preco" inputmode="decimal"><span class="afixo suf">/${und}</span></div>
          <span class="ajuda">Sugerido = custo ÷ (1 − (fixas ${pct(enc.fixas, 0)} + impostos ${pct(enc.impostos, 0)} + taxas ${pct(enc.taxa, 0)} + margem) ÷ 100)${+cfg.arredondamento > 0 ? `, arredondado para ,${String(Math.round(cfg.arredondamento * 100)).padStart(2, '0')}` : ''}.</span></div>
        <div class="grupo-btn mt-2"><button class="btn" type="button" id="sim-usar">${ico('ok', 'p')}Usar este preço</button>
          <button class="btn fantasma" type="button" id="sim-alvo">Salvar margem como alvo</button></div>
      </div>
      <div class="g-sim-res">
        <div class="g-sim-stats" id="sim-stats"></div>
        <div class="g-comp"><div class="g-comp-tit">Para onde vai cada ${esc(brl(1))} do preço</div><div class="g-comp-barra" id="sim-barra"></div><div class="g-comp-leg" id="sim-leg"></div></div>
        <div id="sim-pe"></div>
      </div></div>`);
    const elM = $('#sim-m', box), elP = $('#sim-p', box);
    let preco = sugerido(custo, m0, cfg), margem = m0;
    const fmtP = v => (v === null ? '' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(v));
    elP.value = fmtP(preco);

    const calc = () => {
      $('#sim-mv', box).textContent = pct(margem, 0);
      elM.style.setProperty('--p', `${+elM.value / 60 * 100}%`);
      const stats = $('#sim-stats', box), barra = $('#sim-barra', box), leg = $('#sim-leg', box), pe = $('#sim-pe', box);
      if (!(preco > 0)) {
        stats.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>Com essa margem a soma dos percentuais passa de 100%: não existe preço que cubra tudo.</span></div>`;
        barra.innerHTML = ''; leg.innerHTML = ''; pe.innerHTML = ''; $('#sim-usar', box).disabled = true; return;
      }
      $('#sim-usar', box).disabled = false;
      const vFix = preco * enc.fixas / 100, vImp = preco * enc.impostos / 100, vTax = preco * enc.taxa / 100;
      const lucro = preco - custo - vFix - vImp - vTax;
      const contrib = preco - custo - vImp - vTax;
      const margemReal = lucro / preco * 100;
      const mesmo = Math.abs(preco - +p.preco_venda) < 0.005;
      stats.innerHTML = `
        <div class="g-stat destaque"><span>Preço</span><b>${esc(brl(preco))}</b><small>${mesmo ? 'é o preço atual' : `atual ${esc(brl(p.preco_venda))}`}</small></div>
        <div class="g-stat"><span>Markup</span><b>${esc(num(preco / custo, 2))}×</b><small>preço ÷ custo (${esc(brlU(custo))})</small></div>
        <div class="g-stat"><span>Lucro por ${und}</span><b class="${lucro < 0 ? 'perigo-t' : 'ok-t'}">${esc(brl(lucro))}</b><small>margem real ${esc(pct(margemReal, 1))}</small></div>
        <div class="g-stat"><span>Contribuição por ${und}</span><b>${esc(brl(contrib))}</b><small>preço − custo − impostos − taxas</small></div>`;
      const partes = [
        { rot: 'Custo', v: custo, cor: 'var(--c-custo)' }, { rot: 'Despesas fixas', v: vFix, cor: 'var(--g5)' },
        { rot: 'Impostos', v: vImp, cor: 'var(--g4)' }, { rot: 'Taxas', v: vTax, cor: 'var(--g6)' },
        { rot: lucro < 0 ? 'Prejuízo' : 'Lucro', v: lucro, cor: lucro < 0 ? 'var(--perigo)' : 'var(--c-lucro)' }
      ];
      const soma = partes.reduce((a, x) => a + Math.abs(x.v), 0) || 1;
      barra.innerHTML = partes.filter(x => Math.abs(x.v) > 0.0001).map(x => `<span style="flex-basis:${(Math.abs(x.v) / soma * 100).toFixed(2)}%;background:${x.cor}" title="${esc(x.rot)}: ${esc(brl(x.v))}"></span>`).join('');
      leg.innerHTML = partes.map(x => `<span><i style="background:${x.cor}"></i>${esc(x.rot)} <b>${esc(brl(x.v))}</b> <em>${esc(pct(x.v / preco * 100, 0))}</em></span>`).join('');
      if (fixasMes > 0 && contrib > 0) {
        const n = fixasMes / contrib;
        pe.innerHTML = `<div class="g-pe-sim">${ico('despesa')}<div><b>${esc(un() === 'kg' ? qtd(n, 'kg') : `${num(Math.ceil(n))} unidades`)}</b> por mês pagam as despesas fixas de ${esc(nomeMes(mes))} (${esc(brl(fixasMes))}),
          cerca de <b>${esc(un() === 'kg' ? qtd(n / 30, 'kg') : num(Math.ceil(n / 30)))}</b> por dia, se só este produto fosse vendido.</div></div>`;
      } else if (!(fixasMes > 0)) {
        pe.innerHTML = `<p class="nota">Nenhuma despesa fixa lançada em ${esc(nomeMes(mes))}. <a class="link" href="#/despesas">Lançar despesas</a></p>`;
      } else pe.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>Com este preço cada venda não paga nem o custo: as despesas fixas nunca seriam cobertas.</span></div>`;
    };
    elM.addEventListener('input', () => { margem = +elM.value; preco = sugerido(custo, margem, cfg); elP.value = fmtP(preco); calc(); });
    elP.addEventListener('input', () => {
      const v = paraNumero(elP.value);
      preco = v > 0 ? v : null;
      if (preco) { margem = (1 - custo / preco) * 100 - enc.total; elM.value = Math.max(0, Math.min(60, Math.round(margem))); }
      calc();
    });
    elP.addEventListener('blur', () => { if (preco) elP.value = fmtP(preco); });
    $('#sim-usar', box).addEventListener('click', e => ocupado(e.currentTarget, async () => {
      try {
        const novo = r2(preco);
        await ctx.q('produtos').update({ preco_venda: novo }).eq('id', p.id);
        toast(`Preço de ${p.nome} agora é ${brl(novo)}.`);
        await atualizar();
      } catch (err) { toast(mensagemErro(err), 'erro'); }
    }));
    $('#sim-alvo', box).addEventListener('click', e => ocupado(e.currentTarget, async () => {
      try {
        const m = Math.max(0, Math.round(margem * 100) / 100);
        await ctx.q('produtos').update({ margem_alvo_pct: m }).eq('id', p.id);
        toast(`Margem-alvo de ${p.nome}: ${pct(m, 0)}.`);
        await atualizar();
      } catch (err) { toast(mensagemErro(err), 'erro'); }
    }));
    calc();
  }

  async function atualizar() { await ler(); cabecalho(); desenharResumo(); desenharSim(); desenharFicha(); }
  const atualizarTudo = atualizar;
  cabecalho(); desenharFicha(); desenharResumo(); desenharSim();
}
