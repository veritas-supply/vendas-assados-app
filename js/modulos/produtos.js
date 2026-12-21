/* Produtos e preços: cadastro, ficha técnica e preço calculado.
   Rotas: #/produtos · #/produtos/<id>
   Regras (contrato): a ficha técnica é por 1 un (produto un) ou por 1 kg CRU (produto kg; custo por kg vendido = custo ÷ rendimento).
   Preço sugerido = custo ÷ (1 − (fixas + impostos + taxa + margem)/100), arredondado conforme configuracoes.arredondamento.
   Preço automático (produtos.preco_automatico): o preço de venda segue o sugerido e acompanha o custo dos insumos.
   Ao escolher um preço, ele fica fixado (preco_venda) até voltar ao automático. v_produtos.preco_atual é o preço que vale. */
import { $, $$, h, esc, ico, selo, brl, num, pct, qtd, hojeISO, paraNumero, toast, modal, confirmar, formulario, tabela,
  carregando, vazio, kpi, ocupado, debounce } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { categorias, erroHTML, brlU, encargos, sugerido, inicioMes, fimMes, nomeMes, margemReal, precoBruto, opcoesPreco } from '../gestao.js';

export const titulo = 'Produtos e preços';

const CORES = [['', 'Automática'], ['var(--g1)', 'Vinho'], ['var(--g2)', 'Âmbar'], ['var(--g3)', 'Oliva'], ['var(--g4)', 'Terracota'], ['var(--g5)', 'Ardósia'], ['var(--g6)', 'Areia']];
const corSegura = c => (c && /^(var\(--g[1-6]\)|#[0-9a-f]{3,8})$/i.test(c) ? c : '');
const UN = { un: 'Unidade', kg: 'Quilo' };
const alvoDe = (p, cfg) => +(p.margem_alvo_pct ?? cfg.margem_padrao_pct ?? 20);
const r2 = n => Math.round((+n || 0) * 100) / 100;
const temCusto = p => +p.custo > 0;
const precoDe = p => +(p.preco_atual ?? p.preco_venda) || 0;

export const seloPreco = p => (p.preco_automatico && temCusto(p) ? selo('Automático', 'info') : selo('Fixado', ''));
function seloMargem(p, cfg) {
  if (!temCusto(p)) return selo('Sem ficha', 'alerta');
  if (p.margem_real_pct === null || p.margem_real_pct === undefined) return selo('Sem preço', 'alerta');
  return selo(pct(p.margem_real_pct, 1), +p.margem_real_pct < alvoDe(p, cfg) - 0.05 ? 'perigo' : 'ok');
}

// ------------------------------------------------------------------ cadastro (novo e editar)
async function editarProduto(ctx, p, cats) {
  const cfg = ctx.config;
  const campos = [
    { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 60, largura: 'inteira', placeholder: 'Ex.: Frango assado, Farofa, Coca-Cola lata' },
    { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', opcoes: cats, vazio: 'Sem categoria', ajuda: 'Agrupa os botões na tela de venda.' },
    { nome: 'unidade_venda', rotulo: 'Vende por', tipo: 'select', obrigatorio: true, opcoes: [['un', 'Unidade'], ['kg', 'Quilo (no peso)']],
      ajuda: 'Quilo: na venda o sistema pede o peso.' },
    { nome: 'rendimento_pct', rotulo: 'Quanto sobra depois de assado', tipo: 'number', sufixo: '%', min: 1, max: 100, largura: 'inteira', visivel: v => v.unidade_venda === 'kg',
      ajuda: 'De cada 1 kg de carne crua, quanto vira assado. Ex.: costela ~60%, frango ~70%. Assim o custo e a baixa no estoque saem certos.',
      validar: (v, t) => (t.unidade_venda === 'kg' && !(v > 0) ? 'Informe quanto sobra (ex.: 70).' : null) },
    { nome: 'margem_alvo_pct', rotulo: 'Margem de lucro desejada', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 99, placeholder: `Padrão: ${num(cfg.margem_padrao_pct ?? 20, 0)}%`,
      ajuda: 'O lucro que você quer sobre o preço. Vazio = a margem padrão das Configurações.' },
    { nome: 'cor', rotulo: 'Cor do botão na venda', tipo: 'select', opcoes: CORES.slice(1), vazio: 'Automática' },
    { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', linhas: 2, maxlength: 300, largura: 'inteira', placeholder: 'Opcional. Ex.: acompanha farofa' },
    { nome: 'ativo', rotulo: 'Ativo (aparece na tela de venda)', tipo: 'checkbox', largura: 'inteira' }
  ];
  const base = p ? { ...p, cor: corSegura(p.cor) } : { unidade_venda: 'un', rendimento_pct: 70, cor: '', ativo: true };
  return formulario(campos, base, {
    titulo: p ? 'Editar produto' : 'Novo produto', largura: 'largo',
    sub: p ? '' : 'Não precisa informar o preço: ele é calculado pela ficha técnica (o que vai no produto) e pela margem desejada.',
    aoSalvar: async v => {
      const dados = { ...v, cor: v.cor || null, rendimento_pct: v.unidade_venda === 'kg' ? v.rendimento_pct : 100 };
      if (p) { await ctx.q('produtos').update(dados).eq('id', p.id); return; }
      const [n] = await ctx.q('produtos').insert({ ...dados, preco_venda: 0, preco_automatico: true }).select('id');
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
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">O preço de cada produto sai do custo da ficha técnica mais a margem desejada.</p>
      <div class="pg-acoes"><button class="btn" type="button" id="p-novo">${ico('mais', 'p')}Novo produto</button></div></div>
    <div class="kpis" id="p-kpis"></div>
    <div class="g-filtros g-filtros-solto">
      <div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Buscar produto" aria-label="Buscar produto" id="p-busca"></div>
      <button type="button" class="chip" aria-pressed="false" id="p-inativos">Mostrar inativos</button>
    </div>
    <div id="p-lista">${carregando()}</div>`;

  async function carregar() {
    try {
      [prods, catsTodas] = await Promise.all([
        ctx.q('v_produtos').select('*').order('nome'),
        ctx.q('categorias').select('id,nome,ordem,ativo').eq('tipo', 'produto').order('ordem').order('nome')
      ]);
      cats = catsTodas.filter(c => c.ativo).map(c => ({ valor: c.id, rotulo: c.nome }));
      kpis(); desenhar();
    } catch (e) { $('#p-lista', el).innerHTML = erroHTML(e); }
  }
  function kpis() {
    const at = prods.filter(p => p.ativo);
    const comPreco = at.filter(p => precoDe(p) > 0 && temCusto(p));
    const abaixo = comPreco.filter(p => +p.margem_real_pct < alvoDe(p, cfg) - 0.05);
    const semFicha = at.filter(p => !temCusto(p));
    const fat = comPreco.reduce((a, p) => a + precoDe(p), 0);
    const media = fat ? comPreco.reduce((a, p) => a + +p.margem_real_pct * precoDe(p), 0) / fat : null;
    $('#p-kpis', el).innerHTML = [
      kpi({ rotulo: 'Produtos ativos', valor: String(at.length), sub: `${at.filter(p => p.preco_automatico && temCusto(p)).length} no automático` }),
      kpi({ rotulo: 'Sem ficha técnica', valor: String(semFicha.length), sub: semFicha.length ? esc(semFicha.slice(0, 3).map(p => p.nome).join(', ')) : 'Todos com ficha' }),
      kpi({ rotulo: 'Abaixo da margem', valor: String(abaixo.length), sub: abaixo.length ? esc(abaixo.slice(0, 3).map(p => p.nome).join(', ')) : 'Todos em dia' }),
      kpi({ rotulo: 'Margem real média', valor: media === null ? '—' : pct(media, 1), sub: `Desejada: ${pct(cfg.margem_padrao_pct ?? 20, 0)}`, destaque: true })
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
        { titulo: 'Custo', alinhar: 'dir', render: p => (temCusto(p) ? `${esc(brlU(p.custo))}<span class="g-por">/${p.unidade_venda}</span>` : '<span class="mudo">sem ficha</span>') },
        { titulo: 'Preço de venda', alinhar: 'dir', render: p => (precoDe(p) > 0 ? `<span class="forte">${esc(brl(precoDe(p)))}</span><small>${p.preco_automatico && temCusto(p) ? 'automático' : 'fixado'}</small>` : '<span class="alerta-t forte">sem preço</span>') },
        { titulo: 'Margem real', alinhar: 'dir', render: p => seloMargem(p, cfg) }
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
  carregar();
}

// ==================================================================== Detalhe: ficha técnica e preço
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
      <section class="cartao justo c7" id="pd-ficha"></section>
      <section class="cartao c5" id="pd-preco"></section>
      <section class="cartao c12" id="pd-opcoes"></section>
    </div>`;
  const insPorId = () => new Map(insumos.map(i => [i.id, i]));
  const un = () => p.unidade_venda;
  const porTxt = () => (un() === 'kg' ? 'por 1 kg de carne crua' : 'por 1 unidade vendida');

  async function salvarPreco(dados, msg) {
    await ctx.q('produtos').update(dados).eq('id', p.id);
    toast(msg);
    await atualizar();
  }

  function cabecalho() {
    ctx.titulo(p.nome);
    $('#pd-cab', el).innerHTML = `<div class="g-prod-tit"><i class="g-cor g" style="background:${corSegura(p.cor) || 'var(--c-neutro)'}"></i>
        <div><h2>${esc(p.nome)}</h2><div class="linha mt-1">${selo(UN[un()], 'sem-ponto')}${p.categoria_nome ? selo(p.categoria_nome, 'sem-ponto') : ''}${seloPreco(p)}${p.ativo ? '' : selo('Inativo', 'alerta')}</div></div></div>
      <div class="pg-acoes"><button class="btn sec" type="button" id="pd-ed">${ico('editar', 'p')}Editar</button>
        <button class="btn fantasma perigo" type="button" id="pd-ex">${ico('lixo', 'p')}Excluir</button></div>`;
    $('#pd-ed', el).addEventListener('click', async () => { if (await editarProduto(ctx, p, cats)) { toast('Alterações salvas.'); await atualizar(); } });
    $('#pd-ex', el).addEventListener('click', async () => {
      if (!await confirmar(`Excluir "${p.nome}" e a ficha técnica dele? Se o produto já foi vendido, não dá para excluir: desative-o em Editar.`, { titulo: 'Excluir produto', perigo: true, sim: 'Excluir' })) return;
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
    box.innerHTML = `<div class="cartao-topo"><div><h2>Ficha técnica</h2><p class="sub">Os insumos que vão no produto, <b>${porTxt()}</b>. Cada venda dá baixa nesses insumos, e o custo do produto sai daqui.</p></div>
      <div class="cartao-acoes"><button class="btn peq" type="button" id="pd-add">${ico('mais', 'p')}Adicionar insumo</button></div></div><div class="lista"></div>`;
    const tab = tabela([
      { titulo: 'Insumo', principal: true, render: l => `<span class="forte">${esc(l.nome)}</span><small class="g-por bloco">${esc(brlU(l.custo_unit))}/${esc(l.unidade)}</small>` },
      { titulo: un() === 'kg' ? 'Por kg cru' : 'Quantidade', alinhar: 'dir', render: l => esc(qtd(l.quantidade, l.unidade)) },
      { titulo: 'Custo', alinhar: 'dir', render: l => `<span class="forte">${esc(brlU(l.custo_linha))}</span>` },
      { titulo: '', classe: 'acoes', alinhar: 'dir', render: () => `<div class="acoes-linha"><button class="btn fantasma btn-ic peq" type="button" data-ed aria-label="Editar quantidade" title="Editar quantidade">${ico('editar', 'p')}</button>
        <button class="btn fantasma perigo btn-ic peq" type="button" data-ex aria-label="Tirar da ficha" title="Tirar da ficha">${ico('lixo', 'p')}</button></div>` }
    ], linhas, {
      vazio: 'Ficha vazia: sem ela o sistema não sabe o custo nem calcula o preço. Adicione os insumos que vão no produto.',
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
      $('.lista', box).insertAdjacentHTML('beforeend', `<div class="g-rend"><span>${ico('balanca', 'p')}1 kg cru custa <b>${esc(brlU(total))}</b> e rende <b>${esc(pct(rend, 0))}</b> de assado</span>
        <span>Custo por kg vendido: <b class="marca-t">${esc(brlU(total / (rend / 100)))}</b></span></div>`);
    }
    $('#pd-add', el).addEventListener('click', () => linhaFicha(null));
  }

  function linhaFicha(l) {
    const usados = new Set(ficha.map(f => f.insumo_id));
    const ops = insumos.filter(i => (i.ativo && !usados.has(i.id)) || i.id === l?.insumo_id);
    if (!l && !ops.length) return toast(insumos.length ? 'Todos os insumos ativos já estão na ficha. Cadastre mais em Insumos.' : 'Cadastre primeiro os insumos (menu Insumos).', 'info');
    const mapa = insPorId();
    const form = h('form', { class: 'form-grade', novalidate: true, autocomplete: 'off' });
    form.innerHTML = `<div class="campo inteira"><label for="ft-ins">Insumo</label><select id="ft-ins" class="entrada"${l ? ' disabled' : ''}>${l ? '' : '<option value="">Escolha…</option>'}
        ${ops.map(i => `<option value="${i.id}"${i.id === l?.insumo_id ? ' selected' : ''}>${esc(i.nome)} (${esc(i.unidade)})</option>`).join('')}</select></div>
      <div class="campo inteira"><label for="ft-q">Quantidade ${porTxt()}</label>
        <div class="com-afixo tem-suf"><input id="ft-q" class="entrada num" inputmode="decimal" value="${l ? String(+l.quantidade).replace('.', ',') : ''}" placeholder="0"><span class="afixo suf" id="ft-un">un</span></div>
        <span class="ajuda" id="ft-aj"></span></div>
      <div class="aviso perigo inteira" id="ft-erro" hidden></div>`;
    const ler = () => ({ ins: mapa.get(Number($('#ft-ins', form).value)), q: paraNumero($('#ft-q', form).value) });
    const atualizarAjuda = () => {
      const { ins, q } = ler();
      $('#ft-un', form).textContent = ins?.unidade || '';
      $('#ft-aj', form).innerHTML = !ins ? (un() === 'kg' ? 'Ex.: 1 kg de costela crua e 0,030 kg de tempero para cada 1 kg cru.' : 'Ex.: 1 un de frango cru, 0,050 kg de tempero, 1 embalagem.')
        : `Custo do insumo: ${esc(brlU(ins.custo_medio))}/${esc(ins.unidade)} · nesta ficha: <b>${esc(brlU((q || 0) * +ins.custo_medio))}</b>`
          + (ins.unidade === 'g' || ins.unidade === 'ml' ? ' · atenção: a unidade é ' + esc(ins.unidade) : '');
    };
    form.addEventListener('input', atualizarAjuda); form.addEventListener('change', atualizarAjuda);
    atualizarAjuda();
    return modal({
      titulo: l ? `Quantidade de ${l.nome}` : 'Adicionar insumo à ficha', sub: p.nome, corpo: form, largura: 'estreito',
      acoes: [{ rotulo: 'Cancelar', valor: null, tipo: 'sec' }, { rotulo: 'Salvar', aoClicar: async () => {
        const { ins, q } = ler(), erro = $('#ft-erro', form);
        erro.hidden = true;
        if (!ins) { erro.textContent = 'Escolha o insumo.'; erro.hidden = false; return false; }
        if (!(q > 0)) { erro.textContent = 'Informe uma quantidade maior que zero.'; erro.hidden = false; $('#ft-q', form).focus(); return false; }
        if (l) await ctx.q('ficha_tecnica').update({ quantidade: q }).eq('id', l.id);
        else await ctx.q('ficha_tecnica').insert({ produto_id: p.id, insumo_id: ins.id, quantidade: q });
        toast(l ? 'Quantidade atualizada.' : `${ins.nome} incluído na ficha.`);
        await atualizar();
      } }]
    });
  }
  async function removerLinha(l) {
    if (!await confirmar(`Tirar "${l.nome}" da ficha de ${p.nome}?`, { titulo: 'Tirar da ficha', perigo: true, sim: 'Tirar' })) return;
    try { await ctx.q('ficha_tecnica').delete().eq('id', l.id); toast('Removido da ficha.'); await atualizar(); }
    catch (e) { toast(mensagemErro(e), 'erro'); }
  }

  // ---------------------------------------------------------------- preço de venda (o que vale hoje)
  async function precoManual() {
    const r = await formulario([
      { nome: 'preco', rotulo: `Preço por ${un() === 'kg' ? 'kg' : 'unidade'}`, tipo: 'money', obrigatorio: true, min: 0, largura: 'inteira',
        validar: v => (v > 0 ? null : 'Informe um preço maior que zero.') }
    ], { preco: precoDe(p) || null }, {
      titulo: 'Preço de venda', sub: temCusto(p) ? 'O preço fica fixado: não acompanha mais o custo dos insumos.' : 'Sem ficha técnica o sistema não calcula o preço. Este valor fica fixado.',
      salvarTexto: 'Fixar preço', largura: 'estreito',
      aoSalvar: v => ctx.q('produtos').update({ preco_venda: r2(v.preco), preco_automatico: false }).eq('id', p.id)
    });
    if (r) { toast(`Preço de ${p.nome}: ${brl(r.preco)} (fixado).`); await atualizar(); }
  }

  function desenharPreco() {
    const box = $('#pd-preco', el);
    const alvo = alvoDe(p, cfg), preco = precoDe(p), auto = p.preco_automatico && temCusto(p);
    const por = un() === 'kg' ? 'kg' : 'unidade';
    const abaixo = temCusto(p) && preco > 0 && +p.margem_real_pct < alvo - 0.05;
    box.innerHTML = `<div class="cartao-topo"><div><h2>Preço de venda</h2><p class="sub">${auto ? 'Automático: segue o custo da ficha e a margem desejada. Se um insumo ficar mais caro, o preço na venda acompanha.' : temCusto(p) ? 'Fixado: não muda sozinho quando o custo muda.' : 'Sem ficha técnica o custo é desconhecido.'}</p></div></div>
      <div class="g-preco-atual"><span>${auto ? 'Preço automático' : 'Preço fixado'}</span><b>${preco > 0 ? esc(brl(preco)) : '—'}</b><small>por ${por} na tela de venda</small></div>
      <dl class="lista-def">
        <dt>Custo por ${un() === 'kg' ? 'kg vendido' : 'unidade'}</dt><dd>${temCusto(p) ? esc(brlU(p.custo)) : '<span class="alerta-t">falta a ficha técnica</span>'}</dd>
        <dt>Margem desejada</dt><dd>${esc(pct(alvo, 0))}${p.margem_alvo_pct === null || p.margem_alvo_pct === undefined ? ' <small class="mudo">(padrão)</small>' : ''}</dd>
        <dt>Margem real</dt><dd>${seloMargem(p, cfg)}</dd>
        ${!auto && temCusto(p) && p.preco_sugerido !== null ? `<dt>Preço automático seria</dt><dd class="marca-t">${esc(brl(p.preco_sugerido))}</dd>` : ''}
      </dl>
      ${!temCusto(p) ? `<div class="aviso alerta mt-2">${ico('alerta')}<span>Cadastre a ficha técnica para o sistema calcular o custo e o preço. Enquanto isso, você pode fixar um preço manual.</span></div>` : ''}
      ${abaixo && !auto ? `<div class="aviso perigo mt-2">${ico('alerta')}<span>Com o preço fixado, a margem real (${esc(pct(p.margem_real_pct, 1))}) está abaixo da desejada (${esc(pct(alvo, 0))}). Volte ao automático ou escolha um preço novo abaixo.</span></div>` : ''}
      ${abaixo && auto ? `<div class="aviso info mt-2">${ico('info')}<span>A margem real fica um pouco abaixo da desejada porque os percentuais somam perto de 100%. Revise em Configurações › Precificação.</span></div>` : ''}
      <div class="grupo-btn mt-2">
        ${!auto && temCusto(p) && p.preco_sugerido !== null ? `<button class="btn" type="button" id="pd-auto">${ico('atualizar', 'p')}Voltar ao preço automático</button>` : ''}
        <button class="btn ${!temCusto(p) && !(preco > 0) ? '' : 'sec'}" type="button" id="pd-manual">${ico('editar', 'p')}${temCusto(p) ? 'Digitar outro preço' : preco > 0 ? 'Mudar o preço' : 'Definir um preço manual'}</button>
      </div>`;
    $('#pd-auto', box)?.addEventListener('click', e => ocupado(e.currentTarget, async () => {
      try { await salvarPreco({ preco_automatico: true }, `Preço de ${p.nome} voltou ao automático.`); } catch (err) { toast(mensagemErro(err), 'erro'); }
    }));
    $('#pd-manual', box).addEventListener('click', precoManual);
  }

  // ---------------------------------------------------------------- melhor preço de lançamento
  function desenharOpcoes() {
    const box = $('#pd-opcoes', el);
    const custo = +p.custo || 0;
    const enc = encargos(cfg);
    const und = un() === 'kg' ? 'kg' : 'un';
    box.hidden = !(custo > 0);
    if (!(custo > 0)) { box.innerHTML = ''; return; }
    let margem = alvoDe(p, cfg);
    box.innerHTML = `<div class="cartao-topo"><div><h2>Melhor preço de lançamento</h2>
        <p class="sub">O preço que cobre o custo (${esc(brlU(custo))}), as despesas fixas (${esc(pct(enc.fixas, 0))}), os impostos (${esc(pct(enc.impostos, 0))}), as taxas (${esc(pct(enc.taxa, 0))}) e ainda deixa a margem desejada. Escolha uma opção para fixar o preço.</p></div>
        <div class="g-margem-campo"><label for="op-m">Margem desejada</label><div class="com-afixo tem-suf"><input id="op-m" class="entrada num" inputmode="decimal" value="${esc(num(margem, 0))}"><span class="afixo suf">%</span></div></div></div>
      <div id="op-lista" class="opcoes-preco"></div>
      <div class="linha mt-2" id="op-salvar-m" hidden><span class="nota cresce">A margem mudou só nesta simulação.</span><button class="btn sec peq" type="button" id="op-m-salvar">${ico('ok', 'p')}Salvar como margem desejada</button></div>
      <div class="g-comp mt-3"><div class="g-comp-tit">Para onde vai o preço de venda atual (${esc(brl(precoDe(p)))})</div><div class="g-comp-barra" id="op-barra"></div><div class="g-comp-leg" id="op-leg"></div></div>
      <div id="op-pe" class="mt-2"></div>`;
    const lista = $('#op-lista', box);
    const calc = () => {
      const bruto = precoBruto(custo, margem, cfg);
      if (bruto === null) {
        lista.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>Com essa margem a soma dos percentuais passa de 100%: não existe preço que cubra tudo. Diminua a margem.</span></div>`;
        return;
      }
      const auto = sugerido(custo, margem, cfg);
      const usandoAuto = p.preco_automatico && Math.abs(margem - alvoDe(p, cfg)) < 0.005;
      const ops = [{ rotulo: 'Automático', valor: auto, auto: true }, ...opcoesPreco(custo, margem, cfg).filter(o => auto == null || Math.abs(o.valor - auto) >= 0.005).map(o => ({ ...o, auto: false }))];
      lista.innerHTML = ops.map((o, i) => {
        const m = margemReal(o.valor, custo, cfg), lucro = o.valor * m / 100;
        const emUso = o.auto ? usandoAuto : !p.preco_automatico && Math.abs(o.valor - +p.preco_venda) < 0.005;
        return `<div class="opcao-preco${o.auto ? ' auto' : ''}${emUso ? ' em-uso' : ''}">
          <span class="opcao-rot">${o.auto ? `${ico('atualizar', 'p')}Automático` : esc(o.rotulo)}</span>
          <b class="opcao-valor">${esc(brl(o.valor))}<small>/${und}</small></b>
          <span class="opcao-det">Margem real <b class="${m < margem - 0.05 ? 'perigo-t' : 'ok-t'}">${esc(pct(m, 1))}</b></span>
          <span class="opcao-det">Lucro <b>${esc(brl(lucro))}</b> por ${und}</span>
          ${o.auto ? '<span class="opcao-nota">Acompanha o custo dos insumos</span>' : '<span class="opcao-nota">Fica fixo até você mudar</span>'}
          ${emUso ? `<span class="btn sec peq bloco opcao-uso" aria-disabled="true">${ico('ok', 'p')}Em uso</span>`
            : `<button class="btn ${i === 0 ? '' : 'sec'} peq bloco" type="button" data-op="${i}">${o.auto ? 'Usar o automático' : 'Escolher este preço'}</button>`}
        </div>`;
      }).join('');
      $$('[data-op]', lista).forEach(b => b.addEventListener('click', () => ocupado(b, async () => {
        const o = ops[+b.dataset.op];
        const mudouMargem = Math.abs(margem - alvoDe(p, cfg)) >= 0.005;
        const dados = o.auto ? { preco_automatico: true } : { preco_automatico: false, preco_venda: r2(o.valor) };
        if (mudouMargem) dados.margem_alvo_pct = Math.round(margem * 100) / 100;
        try {
          await salvarPreco(dados, o.auto ? `${p.nome}: preço automático (${brl(o.valor)}).` : `${p.nome}: preço fixado em ${brl(o.valor)}.`);
        } catch (err) { toast(mensagemErro(err), 'erro'); }
      })));
      $('#op-salvar-m', box).hidden = Math.abs(margem - alvoDe(p, cfg)) < 0.005;
    };
    $('#op-m', box).addEventListener('input', debounce(e => {
      const v = paraNumero(e.target.value);
      if (v === null || v < 0 || v > 99) return;
      margem = v; calc();
    }, 200));
    $('#op-m-salvar', box).addEventListener('click', e => ocupado(e.currentTarget, async () => {
      try { await salvarPreco({ margem_alvo_pct: Math.round(margem * 100) / 100 }, `Margem desejada de ${p.nome}: ${pct(margem, 0)}.`); }
      catch (err) { toast(mensagemErro(err), 'erro'); }
    }));
    calc();

    // composição do preço atual e ponto de equilíbrio
    const preco = precoDe(p);
    const barra = $('#op-barra', box), leg = $('#op-leg', box), pe = $('#op-pe', box);
    if (!(preco > 0)) { $('.g-comp', box).hidden = true; return; }
    const vFix = preco * enc.fixas / 100, vImp = preco * enc.impostos / 100, vTax = preco * enc.taxa / 100;
    const lucro = preco - custo - vFix - vImp - vTax, contrib = preco - custo - vImp - vTax;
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
      pe.innerHTML = `<div class="g-pe-sim">${ico('despesa')}<div>Só com este produto, seriam <b>${esc(un() === 'kg' ? qtd(n, 'kg') : `${num(Math.ceil(n))} unidades`)}</b> por mês (cerca de <b>${esc(un() === 'kg' ? qtd(n / 30, 'kg') : num(Math.ceil(n / 30)))}</b> por dia) para pagar as despesas fixas de ${esc(nomeMes(mes))} (${esc(brl(fixasMes))}).</div></div>`;
    } else if (!(fixasMes > 0)) {
      pe.innerHTML = `<p class="nota">Nenhuma despesa fixa lançada em ${esc(nomeMes(mes))}. <a class="link" href="#/despesas">Lançar despesas</a></p>`;
    } else pe.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>Com este preço cada venda não paga nem o custo: as despesas fixas nunca seriam cobertas.</span></div>`;
  }

  async function atualizar() { await ler(); cabecalho(); desenharFicha(); desenharPreco(); desenharOpcoes(); }
  cabecalho(); desenharFicha(); desenharPreco(); desenharOpcoes();
}
