/* Fornecedores: cadastro e tabela de preços por insumo ("fornecedor com seus preços").
   Rotas: #/fornecedores · #/fornecedores/<id> */
import { $, $$, h, esc, ico, selo, brl, pct, data, toast, confirmar, formulario, tabela, carregando, vazio, debounce } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { linkWhats, erroHTML, brlU } from '../gestao.js';
import { detalheCompra } from './compras.js';

export const titulo = 'Fornecedores';

const CAMPOS = [
  { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 80, largura: 'inteira', placeholder: 'Ex.: Granja Boa Vista' },
  { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel', maxlength: 20, placeholder: '(11) 98888-1111' },
  { nome: 'contato', rotulo: 'Pessoa de contato', maxlength: 60 },
  { nome: 'documento', rotulo: 'CNPJ / CPF', maxlength: 20 },
  { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', linhas: 2, placeholder: 'Dias de entrega, pedido mínimo, forma de pagamento…' },
  { nome: 'ativo', rotulo: 'Ativo (aparece nas compras)', tipo: 'checkbox', largura: 'inteira' }
];

const botaoWhats = (tel, peq = true) => {
  const url = linkWhats(tel);
  return url ? `<a class="btn ${peq ? 'sec peq' : 'sec'} g-whats" href="${url}" target="_blank" rel="noopener" title="Conversar no WhatsApp">${ico('whatsapp', 'p')}WhatsApp</a>` : '';
};

async function editar(ctx, f) {
  return formulario(CAMPOS, f || { ativo: true }, {
    titulo: f ? 'Editar fornecedor' : 'Novo fornecedor',
    aoSalvar: async v => {
      if (f) { await ctx.q('fornecedores').update(v).eq('id', f.id); return; }
      const [n] = await ctx.q('fornecedores').insert(v).select('id');
      return { id: n.id };
    }
  });
}

export async function render(el, ctx) {
  el.classList.add('g-tela');
  if (ctx.params[0]) return detalhe(el, ctx, Number(ctx.params[0]));
  let busca = '', inativos = false, linhas = [];
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Quem vende para você e quanto cobra por cada insumo. Os preços se atualizam sozinhos a cada compra.</p>
      <div class="pg-acoes"><button class="btn" type="button" id="f-novo">${ico('mais', 'p')}Novo fornecedor</button></div></div>
    <section class="cartao justo">
      <div class="g-filtros g-filtros-topo">
        <div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Buscar por nome ou contato" aria-label="Buscar fornecedor" id="f-busca"></div>
        <button type="button" class="chip" aria-pressed="false" id="f-inativos">Mostrar inativos</button>
      </div><div id="f-lista">${carregando()}</div></section>`;
  const lista = $('#f-lista', el);

  async function carregar() {
    try {
      linhas = await ctx.q('fornecedores').select('*, precos_fornecedor(id), compras(data,total)').order('nome');
      desenhar();
    } catch (e) { lista.innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
  }
  function desenhar() {
    const t = busca.trim().toLowerCase();
    const vis = linhas.filter(f => (inativos || f.ativo) && (!t || `${f.nome} ${f.contato || ''}`.toLowerCase().includes(t)));
    const tab = tabela([
      { titulo: 'Fornecedor', principal: true, render: f => `<span class="forte">${esc(f.nome)}</span>${f.contato ? `<small>${esc(f.contato)}</small>` : ''}` },
      { titulo: 'Telefone', render: f => (f.telefone ? `<span class="num">${esc(f.telefone)}</span>` : '<span class="mudo">—</span>') },
      { titulo: 'Preços', alinhar: 'dir', render: f => esc(String(f.precos_fornecedor?.length || 0)) },
      { titulo: 'Última compra', render: f => { const u = (f.compras || []).map(c => c.data).sort().pop(); return u ? esc(data(u)) : '<span class="mudo">—</span>'; } },
      { titulo: 'Situação', render: f => (f.ativo ? selo('Ativo', 'ok') : selo('Inativo')) },
      { titulo: '', classe: 'acoes', alinhar: 'dir', render: f => `<div class="acoes-linha">${linkWhats(f.telefone) ? `<a class="btn fantasma btn-ic peq" href="${linkWhats(f.telefone)}" target="_blank" rel="noopener" aria-label="WhatsApp de ${esc(f.nome)}" title="WhatsApp">${ico('whatsapp', 'p')}</a>` : ''}
          <button class="btn fantasma btn-ic peq" type="button" data-ed aria-label="Editar" title="Editar">${ico('editar', 'p')}</button>
          <button class="btn fantasma perigo btn-ic peq" type="button" data-ex aria-label="Excluir" title="Excluir">${ico('lixo', 'p')}</button></div>` }
    ], vis, {
      aoClicar: f => ctx.ir(`fornecedores/${f.id}`),
      vazio: linhas.length ? 'Nenhum fornecedor com esse filtro.' : 'Nenhum fornecedor cadastrado. Cadastre quem vende frango, carne, carvão e embalagens.'
    });
    $$('tbody tr', tab).forEach((tr, i) => {
      $('[data-ed]', tr)?.addEventListener('click', async () => { if (await editar(ctx, vis[i])) { toast('Alterações salvas.'); carregar(); } });
      $('[data-ex]', tr)?.addEventListener('click', () => excluir(ctx, vis[i], carregar));
    });
    lista.replaceChildren(tab);
  }
  $('#f-busca', el).addEventListener('input', debounce(e => { busca = e.target.value; desenhar(); }, 150));
  $('#f-inativos', el).addEventListener('click', e => { inativos = !inativos; e.currentTarget.setAttribute('aria-pressed', inativos); desenhar(); });
  $('#f-novo', el).addEventListener('click', async () => {
    const r = await editar(ctx, null);
    if (r) { toast('Fornecedor cadastrado. Agora inclua os preços dele.'); ctx.ir(`fornecedores/${r.id}`); }
  });
  carregar();
}

async function excluir(ctx, f, depois) {
  if (!await confirmar(`Excluir "${f.nome}"? A tabela de preços dele também é apagada. As compras antigas continuam, sem o fornecedor. Se quiser só escondê-lo, desative.`, { titulo: 'Excluir fornecedor', perigo: true, sim: 'Excluir' })) return false;
  try { await ctx.q('fornecedores').delete().eq('id', f.id); toast('Fornecedor excluído.'); depois?.(); return true; }
  catch (e) { toast(mensagemErro(e), 'erro'); return false; }
}

// ==================================================================== Detalhe
async function detalhe(el, ctx, id) {
  el.innerHTML = carregando();
  let f, insumos;
  try {
    [f, insumos] = await Promise.all([
      ctx.q('fornecedores').select('*').eq('id', id).maybeSingle(),
      ctx.q('insumos').select('id,nome,unidade,custo_medio,ativo').order('nome')
    ]);
  } catch (e) { el.innerHTML = erroHTML(e); return; }
  if (!f) { el.innerHTML = `<div class="cartao">${vazio('Este fornecedor não existe mais.', { titulo: 'Não encontrado', acao: '<a class="btn sec" href="#/fornecedores">Voltar</a>' })}</div>`; return; }
  ctx.titulo(f.nome);
  const insPorId = new Map(insumos.map(i => [i.id, i]));

  el.innerHTML = `<a class="link g-volta" href="#/fornecedores">${ico('esquerda', 'p')}Fornecedores</a>
    <div class="grade">
      <section class="cartao c4" id="fd-info"></section>
      <div class="c8 pilha">
        <section class="cartao justo">
          <div class="cartao-topo"><div><h2>Tabela de preços</h2><p class="sub">Preço por unidade de cada insumo. Pré-preenche a nova compra e é atualizado a cada compra.</p></div>
            <div class="cartao-acoes"><button class="btn peq" type="button" id="fd-addp">${ico('mais', 'p')}Adicionar preço</button></div></div>
          <div id="fd-precos">${carregando()}</div></section>
        <section class="cartao justo">
          <div class="cartao-topo"><div><h2>Últimas compras</h2></div>
            <div class="cartao-acoes"><a class="btn sec peq" href="#/compras/nova?fornecedor=${id}">${ico('sacola', 'p')}Nova compra</a></div></div>
          <div id="fd-compras">${carregando()}</div></section>
      </div>
    </div>`;

  const info = () => {
    $('#fd-info', el).innerHTML = `<div class="cartao-topo"><div><h2>${esc(f.nome)}</h2><p class="sub">${f.ativo ? 'Ativo' : 'Inativo'}</p></div>
        <div class="cartao-acoes"><button class="btn sec peq" type="button" id="fd-ed">${ico('editar', 'p')}Editar</button></div></div>
      <dl class="lista-def g-def">
        <dt>Telefone</dt><dd>${esc(f.telefone || '—')}</dd>
        <dt>Contato</dt><dd>${esc(f.contato || '—')}</dd>
        <dt>CNPJ / CPF</dt><dd>${esc(f.documento || '—')}</dd>
      </dl>
      ${f.observacao ? `<p class="nota mt-2">${esc(f.observacao)}</p>` : ''}
      <div class="grupo-btn mt-2">${botaoWhats(f.telefone, false)}
        <button class="btn fantasma perigo" type="button" id="fd-ex">${ico('lixo', 'p')}Excluir</button></div>`;
    $('#fd-ed', el).addEventListener('click', async () => {
      const r = await editar(ctx, f);
      if (r) { Object.assign(f, r); toast('Alterações salvas.'); ctx.titulo(f.nome); info(); }
    });
    $('#fd-ex', el).addEventListener('click', async () => { if (await excluir(ctx, f)) ctx.ir('fornecedores'); });
  };
  info();

  let precos = [];
  async function carregarPrecos() {
    const box = $('#fd-precos', el);
    try {
      precos = await ctx.q('precos_fornecedor').select('*').eq('fornecedor_id', id);
      precos.sort((a, b) => (insPorId.get(a.insumo_id)?.nome || '').localeCompare(insPorId.get(b.insumo_id)?.nome || '', 'pt-BR'));
      const tab = tabela([
        { titulo: 'Insumo', principal: true, render: p => `<span class="forte">${esc(insPorId.get(p.insumo_id)?.nome || '(excluído)')}</span>` },
        { titulo: 'Preço', alinhar: 'dir', render: p => `<span><span class="forte">${esc(brlU(p.preco))}</span><span class="g-por">/${esc(insPorId.get(p.insumo_id)?.unidade || 'un')}</span></span>` },
        { titulo: 'Custo médio atual', alinhar: 'dir', render: p => {
          const cm = +insPorId.get(p.insumo_id)?.custo_medio || 0;
          if (!cm) return '<span class="mudo">—</span>';
          const v = (+p.preco - cm) / cm * 100;
          return `${esc(brlU(cm))}${Math.abs(v) >= 1 ? `<small class="${v > 0 ? 'alerta-t' : 'ok-t'}">${v > 0 ? '+' : ''}${esc(pct(v, 0))} vs. custo médio</small>` : ''}`;
        } },
        { titulo: 'Atualizado em', render: p => `<span class="mudo">${esc(data(p.atualizado_em))}</span>` },
        { titulo: '', classe: 'acoes', alinhar: 'dir', render: () => `<div class="acoes-linha">
            <button class="btn fantasma btn-ic peq" type="button" data-ed aria-label="Editar preço" title="Editar preço">${ico('editar', 'p')}</button>
            <button class="btn fantasma perigo btn-ic peq" type="button" data-ex aria-label="Remover" title="Remover">${ico('lixo', 'p')}</button></div>` }
      ], precos, { vazio: 'Nenhum preço cadastrado. Adicione os insumos que este fornecedor vende.', aoClicar: p => editarPreco(p) });
      $$('tbody tr', tab).forEach((tr, i) => {
        $('[data-ed]', tr)?.addEventListener('click', () => editarPreco(precos[i]));
        $('[data-ex]', tr)?.addEventListener('click', () => removerPreco(precos[i]));
      });
      box.replaceChildren(tab);
    } catch (e) { box.innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
  }

  async function editarPreco(p) {
    const usados = new Set(precos.map(x => x.insumo_id));
    const opcoes = insumos.filter(i => (i.ativo && !usados.has(i.id)) || i.id === p?.insumo_id).map(i => ({ valor: i.id, rotulo: `${i.nome} (${i.unidade})` }));
    if (!p && !opcoes.length) return toast('Todos os insumos ativos já têm preço deste fornecedor.', 'info');
    const r = await formulario([
      { nome: 'insumo_id', rotulo: 'Insumo', tipo: 'select', opcoes, obrigatorio: true, vazio: p ? undefined : 'Escolha…', largura: 'inteira', desabilitado: !!p },
      { nome: 'preco', rotulo: 'Preço por unidade do insumo', tipo: 'number', prefixo: 'R$', obrigatorio: true, min: 0, largura: 'inteira',
        ajuda: 'Ex.: R$ 18,50 por frango (un) ou R$ 38,00 por kg de costela.' }
    ], p || {}, {
      titulo: p ? `Preço de ${insPorId.get(p.insumo_id)?.nome || ''}` : 'Adicionar preço', sub: f.nome, largura: 'estreito',
      aoSalvar: async v => {
        const agora = new Date().toISOString();
        if (p) await ctx.q('precos_fornecedor').update({ preco: v.preco, atualizado_em: agora }).eq('id', p.id);
        else await ctx.q('precos_fornecedor').insert({ fornecedor_id: id, insumo_id: v.insumo_id, preco: v.preco, atualizado_em: agora });
      }
    });
    if (r) { toast('Preço salvo.'); carregarPrecos(); }
  }
  async function removerPreco(p) {
    if (!await confirmar(`Remover o preço de "${insPorId.get(p.insumo_id)?.nome || 'insumo'}" deste fornecedor?`, { titulo: 'Remover preço', perigo: true, sim: 'Remover' })) return;
    try { await ctx.q('precos_fornecedor').delete().eq('id', p.id); toast('Preço removido.'); carregarPrecos(); }
    catch (e) { toast(mensagemErro(e), 'erro'); }
  }
  $('#fd-addp', el).addEventListener('click', () => editarPreco(null));

  async function carregarCompras() {
    const box = $('#fd-compras', el);
    try {
      const l = await ctx.q('compras').select('*, itens_compra(id)').eq('fornecedor_id', id).order('data', { ascending: false }).order('id', { ascending: false }).limit(10);
      box.replaceChildren(tabela([
        { titulo: 'Data', principal: true, render: c => `<span class="num">${esc(data(c.data))}</span>` },
        { titulo: 'Itens', alinhar: 'dir', render: c => esc(String(c.itens_compra?.length ?? 0)) },
        { titulo: 'Pagamento', render: c => (c.pago_do_caixa ? selo('Do caixa', 'alerta') : selo('Fora do caixa')) },
        { titulo: 'Total', alinhar: 'dir', render: c => `<span class="forte">${esc(brl(c.total))}</span>` }
      ], l, { vazio: 'Nenhuma compra deste fornecedor ainda.', aoClicar: c => detalheCompra(ctx, c.id, () => { carregarCompras(); }) }));
    } catch (e) { box.innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
  }
  carregarPrecos();
  carregarCompras();
}
