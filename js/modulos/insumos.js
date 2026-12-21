/* Insumos: ingredientes e materiais (carnes, temperos, carvão, embalagens, bebidas de revenda).
   Cadastro, saldo e custo médio. O saldo entra pelas compras e sai sozinho em cada venda, pela ficha técnica.
   Clicar num insumo abre o detalhe: histórico de entradas e saídas, corrigir o saldo (contagem), perda e cadastro.
   Rota: #/insumos (a antiga #/estoque redireciona para cá). */
import { $, $$, h, esc, ico, selo, brl, qtd, dataHora, hojeISO, toast, modal, formulario, tabela, carregando, kpi, debounce } from '../ui.js';
import { UNIDADES_INSUMO, TIPOS_MOV, categorias, erroHTML, brlU, casasUn } from '../gestao.js';

export const titulo = 'Insumos';

/* Formulário de insumo (novo ou editar). Também usado na Nova compra para cadastrar sem sair da tela.
   Devolve a linha salva ({ id, nome, unidade, … }) ou null. */
export async function formInsumo(ctx, ins, { cats, forns, comSaldoInicial = true } = {}) {
  const novo = !ins;
  cats ??= await categorias(ctx, 'insumo');
  forns ??= await ctx.q('fornecedores').select('id,nome,ativo').order('nome');
  let salvo = null; // se a compra inicial falhar, não cadastra o insumo de novo ao tentar outra vez
  const campos = [
    { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 80, largura: 'inteira', placeholder: 'Ex.: Frango inteiro cru, Carvão, Embalagem térmica' },
    { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', opcoes: cats, vazio: 'Sem categoria' },
    { nome: 'unidade', rotulo: 'Unidade', tipo: 'select', obrigatorio: true, opcoes: UNIDADES_INSUMO, ajuda: 'Como você compra e conta este item.' },
    { nome: 'estoque_minimo', rotulo: 'Avisar quando ficar abaixo de', tipo: 'number', min: 0, ajuda: 'Aparece em alerta no Início. 0 = sem aviso.' },
    { nome: 'fornecedor_id', rotulo: 'Fornecedor de costume', tipo: 'select', opcoes: forns.filter(f => f.ativo || f.id === ins?.fornecedor_id).map(f => ({ valor: f.id, rotulo: f.nome })), vazio: 'Nenhum' },
    ...(novo && comSaldoInicial ? [
      { nome: 'saldo_inicial', rotulo: 'Quanto você já tem (opcional)', tipo: 'number', min: 0, ajuda: 'Na unidade escolhida. Entra como uma compra inicial.' },
      { nome: 'custo_inicial', rotulo: 'Quanto pagou por unidade', tipo: 'money', min: 0, visivel: v => +v.saldo_inicial > 0,
        validar: (v, t) => (+t.saldo_inicial > 0 && !(v > 0) ? 'Informe quanto pagou para lançar o saldo inicial.' : null) }
    ] : []),
    { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', linhas: 2, largura: 'inteira' },
    { nome: 'ativo', rotulo: 'Ativo (aparece nas compras e na ficha técnica)', tipo: 'checkbox', largura: 'inteira' }
  ];
  const r = await formulario(campos, ins || { unidade: 'kg', estoque_minimo: 0, ativo: true }, {
    titulo: novo ? 'Novo insumo' : 'Editar insumo',
    sub: novo ? 'Depois o saldo entra pelas compras e sai sozinho em cada venda.' : `Saldo atual: ${qtd(ins.estoque_atual, ins.unidade)}. Para mudar o saldo, use Compras ou "Corrigir saldo".`,
    aoSalvar: async v => {
      const { saldo_inicial, custo_inicial, ...dados } = v;
      if (!novo) { await ctx.q('insumos').update(dados).eq('id', ins.id); salvo = { ...ins, ...dados }; return; }
      if (!salvo) { const [l] = await ctx.q('insumos').insert(dados).select('*'); salvo = l; }
      if (+saldo_inicial > 0) {
        await ctx.rpc('registrar_compra', { p: { fornecedor_id: null, data: hojeISO(), pago_do_caixa: false, observacao: 'Saldo inicial',
          itens: [{ insumo_id: salvo.id, quantidade: +saldo_inicial, preco_unitario: +custo_inicial }] } });
      }
    }
  });
  if (!r) return salvo && novo ? salvo : null;
  toast(novo ? (r.saldo_inicial > 0 ? 'Insumo cadastrado com o saldo inicial.' : 'Insumo cadastrado.') : 'Alterações salvas.');
  return salvo;
}

export async function render(el, ctx) {
  el.classList.add('g-tela');
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Ingredientes e materiais que você compra: carnes, temperos, carvão, embalagens e bebidas.</p>
      <div class="pg-acoes"><a class="btn sec" href="#/compras/nova">${ico('sacola', 'p')}Nova compra</a><button class="btn" type="button" id="i-novo">${ico('mais', 'p')}Novo insumo</button></div></div>
    <div class="kpis tres" id="i-kpis">${carregando()}</div>
    <section class="cartao justo">
      <div class="cartao-topo"><div><h2>Seus insumos</h2><p class="sub">O saldo entra pelas <b>Compras</b> e sai sozinho a cada venda, pela ficha técnica. Toque num insumo para ver o histórico, corrigir o saldo ou registrar uma perda.</p></div></div>
      <div class="g-filtros" id="i-filtros"></div><div id="i-lista">${carregando()}</div></section>`;
  const st = { insumos: [], cats: [], forns: [], busca: '', cat: '', abaixo: ctx.query.get('filtro') === 'baixo', inativos: false };

  async function carregar() {
    const [ins, cats, forns] = await Promise.all([
      ctx.q('v_insumos').select('*').order('nome'),
      categorias(ctx, 'insumo'),
      ctx.q('fornecedores').select('id,nome,ativo').order('nome')
    ]);
    Object.assign(st, { insumos: ins, cats, forns });
    kpis(); filtros(); desenhar();
  }

  function kpis() {
    const ativos = st.insumos.filter(i => i.ativo);
    const valor = ativos.reduce((a, i) => a + (+i.valor_estoque || 0), 0);
    const baixo = ativos.filter(i => i.abaixo_minimo);
    const zerados = ativos.filter(i => +i.estoque_atual <= 0);
    $('#i-kpis', el).innerHTML = [
      kpi({ rotulo: 'Valor em estoque', valor: brl(valor), sub: 'Saldo × custo médio', destaque: true }),
      kpi({ rotulo: 'Cadastrados', valor: String(ativos.length), sub: zerados.length ? `${zerados.length} sem saldo` : 'Todos com saldo' }),
      kpi({ rotulo: 'Abaixo do mínimo', valor: String(baixo.length), sub: baixo.length ? esc(baixo.slice(0, 3).map(i => i.nome).join(', ')) + (baixo.length > 3 ? '…' : '') : 'Tudo em dia' })
    ].join('');
  }

  function filtros() {
    const box = $('#i-filtros', el);
    box.innerHTML = `<div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Buscar insumo" aria-label="Buscar insumo" value="${esc(st.busca)}" data-busca></div>
      <select class="entrada g-sel" aria-label="Categoria" data-cat><option value="">Todas as categorias</option>
        ${st.cats.map(c => `<option value="${c.valor}"${String(c.valor) === st.cat ? ' selected' : ''}>${esc(c.rotulo)}</option>`).join('')}</select>
      <button type="button" class="chip" aria-pressed="${st.abaixo}" data-abaixo>${ico('alerta', 'p')}Abaixo do mínimo</button>
      <button type="button" class="chip" aria-pressed="${st.inativos}" data-inativos>Mostrar inativos</button>`;
    $('[data-busca]', box).addEventListener('input', debounce(e => { st.busca = e.target.value; desenhar(); }, 150));
    $('[data-cat]', box).addEventListener('change', e => { st.cat = e.target.value; desenhar(); });
    $('[data-abaixo]', box).addEventListener('click', e => { st.abaixo = !st.abaixo; e.currentTarget.setAttribute('aria-pressed', st.abaixo); desenhar(); });
    $('[data-inativos]', box).addEventListener('click', e => { st.inativos = !st.inativos; e.currentTarget.setAttribute('aria-pressed', st.inativos); desenhar(); });
  }

  const situacao = i => (!i.ativo ? selo('Inativo') : i.abaixo_minimo ? selo('Abaixo do mínimo', 'perigo') : +i.estoque_atual <= 0 ? selo('Sem saldo', 'alerta') : selo('Ok', 'ok'));
  function desenhar() {
    const t = st.busca.trim().toLowerCase();
    const linhas = st.insumos.filter(i => (st.inativos || i.ativo) && (!st.cat || String(i.categoria_id) === st.cat)
      && (!st.abaixo || (i.abaixo_minimo && i.ativo)) && (!t || i.nome.toLowerCase().includes(t)));
    const total = linhas.reduce((a, i) => a + (+i.valor_estoque || 0), 0);
    $('#i-lista', el).replaceChildren(tabela([
      { titulo: 'Insumo', principal: true, render: i => `<span class="forte">${esc(i.nome)}</span><small>${esc([i.categoria_nome, i.fornecedor_nome].filter(Boolean).join(' · ') || 'Sem categoria')}</small>` },
      { titulo: 'Saldo', alinhar: 'dir', render: i => `<span class="forte${(i.abaixo_minimo && i.ativo) || +i.estoque_atual < 0 ? ' perigo-t' : ''}">${esc(qtd(i.estoque_atual, i.unidade))}</span>` },
      { titulo: 'Mínimo', alinhar: 'dir', render: i => `<span class="mudo">${esc(+i.estoque_minimo ? qtd(i.estoque_minimo, i.unidade) : '—')}</span>` },
      { titulo: 'Custo médio', alinhar: 'dir', render: i => `${esc(brlU(i.custo_medio))}<span class="g-por">/${esc(i.unidade)}</span>` },
      { titulo: 'Valor', alinhar: 'dir', render: i => esc(brl(i.valor_estoque)) },
      { titulo: 'Situação', render: situacao }
    ], linhas, {
      aoClicar: i => detalhe(i),
      vazio: st.insumos.length ? 'Nenhum insumo com esses filtros.' : 'Nenhum insumo cadastrado ainda. Cadastre o que você compra para preparar e vender.',
      rodape: linhas.length ? [`${linhas.length} ${linhas.length === 1 ? 'insumo' : 'insumos'}`, '', '', '', esc(brl(total)), ''] : null
    }));
  }

  async function recarregar() { try { await carregar(); } catch (e) { toast(e.message, 'erro'); } }

  // ---------------------------------------------------------------- detalhe (histórico e ações)
  const ORIGEM = { venda: 'Venda nº', compra: 'Compra nº', producao: 'Produção nº' };
  function detalhe(i) {
    const corpo = h('div');
    corpo.innerHTML = `<div class="g-resumo-linha">
        <div><span>Saldo</span><b class="${+i.estoque_atual < 0 || (i.abaixo_minimo && i.ativo) ? 'perigo-t' : ''}">${esc(qtd(i.estoque_atual, i.unidade))}</b></div>
        <div><span>Custo médio</span><b>${esc(brlU(i.custo_medio))}<small class="g-por">/${esc(i.unidade)}</small></b></div>
        <div><span>Valor em estoque</span><b>${esc(brl(i.valor_estoque))}</b></div>
      </div>
      <div class="grupo-btn mb-3">
        <a class="btn peq" href="#/compras/nova?insumo=${i.id}">${ico('sacola', 'p')}Comprar</a>
        <button class="btn sec peq" type="button" data-a="ajustar">${ico('balanca', 'p')}Corrigir saldo</button>
        <button class="btn sec peq" type="button" data-a="perda">${ico('menos', 'p')}Registrar perda</button>
        <button class="btn fantasma peq" type="button" data-a="editar">${ico('editar', 'p')}Editar cadastro</button>
      </div>
      <h3 class="g-h3">O que entrou e saiu</h3><div data-hist>${carregando('Carregando histórico…')}</div>`;
    let fechar;
    const acao = async a => {
      fechar?.();
      if (a === 'ajustar') await ajustar(i);
      else if (a === 'perda') await perda(i);
      else if (a === 'editar') { if (await formInsumo(ctx, i, { cats: st.cats, forns: st.forns })) await recarregar(); }
    };
    $$('[data-a]', corpo).forEach(b => b.addEventListener('click', () => acao(b.dataset.a)));
    $('a.btn', corpo).addEventListener('click', () => fechar?.());
    modal({
      titulo: i.nome, sub: [i.categoria_nome || 'Sem categoria', i.fornecedor_nome, +i.estoque_minimo ? `mínimo ${qtd(i.estoque_minimo, i.unidade)}` : ''].filter(Boolean).join(' · '),
      largura: 'largo', corpo, acoes: [{ rotulo: 'Fechar', valor: null, tipo: 'sec' }],
      aoAbrir: async ({ fechar: f }) => {
        fechar = f;
        const alvo = $('[data-hist]', corpo);
        try {
          const l = await ctx.q('movimentos_estoque').select('*').eq('insumo_id', i.id)
            .order('data_hora', { ascending: false }).order('id', { ascending: false }).limit(100);
          alvo.replaceChildren(tabela([
            { titulo: 'Quando', render: m => `<span class="num">${esc(dataHora(m.data_hora))}</span>` },
            { titulo: 'O quê', principal: true, render: m => selo(TIPOS_MOV[m.tipo]?.rotulo || m.tipo, TIPOS_MOV[m.tipo]?.selo || '') },
            { titulo: 'Quantidade', alinhar: 'dir', render: m => `<span class="forte ${+m.quantidade < 0 ? 'perigo-t' : 'ok-t'}">${+m.quantidade > 0 ? '+' : ''}${esc(qtd(m.quantidade, i.unidade))}</span>` },
            { titulo: 'Custo unit.', alinhar: 'dir', render: m => esc(brlU(m.custo_unitario)) },
            { titulo: 'Detalhe', render: m => `<span class="mudo">${esc(m.observacao || (ORIGEM[m.origem] && m.origem_id ? `${ORIGEM[m.origem]} ${m.origem_id}` : ''))}</span>` }
          ], l, { vazio: 'Nada entrou nem saiu ainda.' }));
          if (l.length >= 100) alvo.insertAdjacentHTML('beforeend', '<p class="nota mt-1">Mostrando os 100 movimentos mais recentes.</p>');
        } catch (e) { alvo.innerHTML = erroHTML(e); }
      }
    });
  }

  // ---------------------------------------------------------------- corrigir saldo e perda
  const passo = u => (casasUn(u) ? ', com vírgula para as frações' : '');
  async function ajustar(i) {
    const r = await formulario([
      { nome: 'nova_quantidade', rotulo: 'Quanto você contou', tipo: 'number', sufixo: i.unidade, obrigatorio: true, min: 0, largura: 'inteira',
        ajuda: `O sistema diz ${qtd(i.estoque_atual, i.unidade)}. Informe o que você contou${passo(i.unidade)}.` },
      { nome: 'observacao', rotulo: 'Motivo', largura: 'inteira', maxlength: 200, placeholder: 'Ex.: contagem do fim do mês' }
    ], { observacao: 'Contagem' }, {
      titulo: `Corrigir saldo de ${i.nome}`, sub: 'Use quando a contagem não bate com o sistema. A diferença fica registrada no histórico.', salvarTexto: 'Corrigir', largura: 'estreito',
      aoSalvar: v => ctx.rpc('ajustar_estoque', { p: { insumo_id: i.id, nova_quantidade: v.nova_quantidade, observacao: v.observacao || 'Contagem' } })
    });
    if (!r) return;
    const dif = r.nova_quantidade - +i.estoque_atual;
    toast(Math.abs(dif) < 1e-9 ? 'A contagem confere com o sistema.' : `${i.nome}: ${qtd(r.nova_quantidade, i.unidade)} (${dif > 0 ? '+' : ''}${qtd(dif, i.unidade)}).`);
    await recarregar();
  }

  async function perda(i) {
    const r = await formulario([
      { nome: 'quantidade', rotulo: 'Quantidade perdida', tipo: 'number', sufixo: i.unidade, obrigatorio: true, min: 0, largura: 'inteira',
        validar: v => (v > 0 ? null : 'Informe uma quantidade maior que zero.'), ajuda: `Em estoque: ${qtd(i.estoque_atual, i.unidade)}. Custo: ${brlU(i.custo_medio)} por ${i.unidade}.` },
      { nome: 'observacao', rotulo: 'Motivo', largura: 'inteira', maxlength: 200, placeholder: 'Ex.: estragou, venceu, queimou' }
    ], {}, {
      titulo: `Perda de ${i.nome}`, sub: 'Tira do estoque e entra como perda nos Resultados.', salvarTexto: 'Registrar perda', largura: 'estreito',
      aoSalvar: v => ctx.rpc('registrar_perda', { p: { insumo_id: i.id, quantidade: v.quantidade, observacao: v.observacao } })
    });
    if (!r) return;
    toast(`Perda registrada: ${qtd(r.quantidade, i.unidade)} (${brl(r.quantidade * +i.custo_medio)}).`);
    await recarregar();
  }

  // ---------------------------------------------------------------- partida
  $('#i-novo', el).addEventListener('click', async () => { if (await formInsumo(ctx, null, { cats: st.cats, forns: st.forns })) await recarregar(); });
  try { await carregar(); }
  catch (e) { el.innerHTML = erroHTML(e); }
}
