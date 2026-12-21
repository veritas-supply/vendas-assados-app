/* Estoque: insumos (saldo, custo médio, mínimo), produtos prontos (assados) e movimentos.
   O saldo e o custo só mudam por compra, produção, venda, perda ou ajuste de inventário. */
import { $, $$, h, esc, ico, selo, brl, qtd, dataHora, hojeISO, somarDias, toast, modal, formulario, tabela, abas,
  carregando, kpi, debounce, baixar, paraCSV } from '../ui.js';
import { UNIDADES_INSUMO, TIPOS_MOV, categorias, erroHTML, brlU, casasUn } from '../gestao.js';

export const titulo = 'Estoque';

const ABAS = [
  { id: 'insumos', rotulo: 'Insumos', icone: 'pacote' },
  { id: 'prontos', rotulo: 'Prontos', icone: 'chama' },
  { id: 'movimentos', rotulo: 'Movimentos', icone: 'atualizar' }
];

export async function render(el, ctx) {
  el.classList.add('g-tela');
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Matéria-prima, assados prontos e tudo o que entrou e saiu.</p>
      <div class="pg-acoes"><a class="btn sec" href="#/compras/nova">${ico('sacola', 'p')}Nova compra</a></div></div>
    <div class="kpis" id="e-kpis">${carregando()}</div><div id="e-abas"></div><div id="e-cont"></div>`;
  const st = { insumos: [], prontos: [], cats: [], forns: [], busca: '', cat: '', abaixo: ctx.query.get('filtro') === 'baixo', inativos: false };
  const cont = $('#e-cont', el);
  let abaAtual = null;

  async function carregar() {
    const [ins, pr, cats, forns] = await Promise.all([
      ctx.q('v_insumos').select('*').order('nome'),
      ctx.q('v_produtos').select('*').eq('controle', 'producao').order('ordem').order('nome'),
      categorias(ctx, 'insumo'),
      ctx.q('fornecedores').select('id,nome,ativo').order('nome')
    ]);
    Object.assign(st, { insumos: ins, prontos: pr, cats, forns });
    kpis();
  }

  function kpis() {
    const ativos = st.insumos.filter(i => i.ativo);
    const valorIns = ativos.reduce((a, i) => a + (+i.valor_estoque || 0), 0);
    const baixo = ativos.filter(i => i.abaixo_minimo);
    const prontos = st.prontos.filter(p => p.ativo || +p.estoque_pronto);
    const valorPr = prontos.reduce((a, p) => a + valorPronto(p), 0);
    $('#e-kpis', el).innerHTML = [
      kpi({ rotulo: 'Valor em insumos', valor: brl(valorIns), sub: `${ativos.length} insumos ativos` }),
      kpi({ rotulo: 'Abaixo do mínimo', valor: `${baixo.length}<small>${baixo.length === 1 ? 'insumo' : 'insumos'}</small>`,
        sub: baixo.length ? esc(baixo.slice(0, 3).map(i => i.nome).join(', ')) + (baixo.length > 3 ? '…' : '') : 'Tudo em dia' }),
      kpi({ rotulo: 'Valor em prontos', valor: brl(valorPr), sub: `${prontos.filter(p => +p.estoque_pronto > 0).length} produtos com saldo` }),
      kpi({ rotulo: 'Total em estoque', valor: brl(valorIns + valorPr), sub: 'Insumos + prontos, ao custo', destaque: true })
    ].join('');
  }

  const telas = { insumos: telaInsumos, prontos: telaProntos, movimentos: telaMovimentos };
  function abrir(id) {
    abaAtual = id;
    history.replaceState(null, '', `#/estoque?aba=${id}`);
    const area = h('div', { class: 'entra', role: 'tabpanel', 'aria-labelledby': `aba-${id}` });
    cont.replaceChildren(area);
    Promise.resolve(telas[id](area)).catch(e => { area.innerHTML = erroHTML(e); });
  }
  const recarregar = async () => { await carregar(); if (abaAtual !== 'movimentos') abrir(abaAtual); };

  // ---------------------------------------------------------------- Insumos
  function telaInsumos(area) {
    area.innerHTML = `<section class="cartao justo">
      <div class="cartao-topo"><div><h2>Insumos</h2><p class="sub">Carnes, temperos, embalagens, carvão e itens de revenda. Clique numa linha para ver o histórico.</p></div>
        <div class="cartao-acoes"><button class="btn peq" type="button" data-novo>${ico('mais', 'p')}Novo insumo</button></div></div>
      <div class="g-filtros">
        <div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Buscar insumo" aria-label="Buscar insumo" value="${esc(st.busca)}" data-busca></div>
        <select class="entrada g-sel" aria-label="Categoria" data-cat><option value="">Todas as categorias</option>
          ${st.cats.map(c => `<option value="${c.valor}"${String(c.valor) === st.cat ? ' selected' : ''}>${esc(c.rotulo)}</option>`).join('')}</select>
        <button type="button" class="chip" aria-pressed="${st.abaixo}" data-abaixo>${ico('alerta', 'p')}Abaixo do mínimo</button>
        <button type="button" class="chip" aria-pressed="${st.inativos}" data-inativos>Mostrar inativos</button>
      </div><div class="lista"></div></section>`;
    const lista = $('.lista', area);
    const desenhar = () => {
      const t = st.busca.trim().toLowerCase();
      const linhas = st.insumos.filter(i => (st.inativos || i.ativo) && (!st.cat || String(i.categoria_id) === st.cat)
        && (!st.abaixo || (i.abaixo_minimo && i.ativo)) && (!t || i.nome.toLowerCase().includes(t)));
      const total = linhas.reduce((a, i) => a + (+i.valor_estoque || 0), 0);
      const tab = tabela([
        { titulo: 'Insumo', principal: true, render: i => `<span class="forte">${esc(i.nome)}</span><small>${esc([i.categoria_nome, i.fornecedor_nome].filter(Boolean).join(' · ') || 'Sem categoria')}</small>` },
        { titulo: 'Saldo', alinhar: 'dir', render: i => `<span class="${i.abaixo_minimo && i.ativo ? 'perigo-t forte' : +i.estoque_atual < 0 ? 'perigo-t' : 'forte'}">${esc(qtd(i.estoque_atual, i.unidade))}</span>` },
        { titulo: 'Mínimo', alinhar: 'dir', render: i => `<span class="mudo">${esc(+i.estoque_minimo ? qtd(i.estoque_minimo, i.unidade) : '—')}</span>` },
        { titulo: 'Custo médio', alinhar: 'dir', render: i => `${esc(brlU(i.custo_medio))}<span class="g-por">/${esc(i.unidade)}</span>` },
        { titulo: 'Valor em estoque', alinhar: 'dir', render: i => esc(brl(i.valor_estoque)) },
        { titulo: 'Situação', render: i => !i.ativo ? selo('Inativo') : i.abaixo_minimo ? selo('Abaixo do mínimo', 'perigo') : +i.estoque_atual <= 0 ? selo('Zerado', 'alerta') : selo('Ok', 'ok') },
        { titulo: '', classe: 'acoes', alinhar: 'dir', render: () => botoesAcoes(true) }
      ], linhas, {
        classe: 'acoes-embaixo',
        aoClicar: i => historico(itemInsumo(i)),
        vazio: st.insumos.length ? 'Nenhum insumo com esses filtros.' : 'Nenhum insumo cadastrado ainda. Cadastre o que você compra para assar e vender.',
        rodape: linhas.length ? [`${linhas.length} ${linhas.length === 1 ? 'insumo' : 'insumos'}`, '', '', '', esc(brl(total)), '', ''] : null
      });
      ligarAcoes(tab, linhas.map(itemInsumo), linhas);
      lista.replaceChildren(tab);
    };
    $('[data-busca]', area).addEventListener('input', debounce(e => { st.busca = e.target.value; desenhar(); }, 150));
    $('[data-cat]', area).addEventListener('change', e => { st.cat = e.target.value; desenhar(); });
    $('[data-abaixo]', area).addEventListener('click', e => { st.abaixo = !st.abaixo; e.currentTarget.setAttribute('aria-pressed', st.abaixo); desenhar(); });
    $('[data-inativos]', area).addEventListener('click', e => { st.inativos = !st.inativos; e.currentTarget.setAttribute('aria-pressed', st.inativos); desenhar(); });
    $('[data-novo]', area).addEventListener('click', () => editarInsumo(null));
    desenhar();
  }

  const itemInsumo = i => ({ tipo: 'insumo', id: i.id, nome: i.nome, unidade: i.unidade, saldo: +i.estoque_atual, custo: +i.custo_medio });
  const itemPronto = p => ({ tipo: 'produto', id: p.id, nome: p.nome, unidade: p.unidade_venda, saldo: +p.estoque_pronto, custo: custoPronto(p) });

  function botoesAcoes(editar) {
    const b = (acao, icone, rotulo, extra = '') => `<button class="btn fantasma btn-ic peq ${extra}" type="button" data-acao-item="${acao}" aria-label="${rotulo}" title="${rotulo}">${ico(icone, 'p')}</button>`;
    return `<div class="acoes-linha">${b('ajustar', 'balanca', 'Ajustar (inventário)')}${b('perda', 'menos', 'Registrar perda', 'perigo')}${b('historico', 'relogio', 'Histórico')}${editar ? b('editar', 'editar', 'Editar cadastro') : ''}</div>`;
  }
  function ligarAcoes(tab, itens, brutos) {
    $$('tbody tr', tab).forEach((tr, i) => $$('[data-acao-item]', tr).forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.acaoItem;
      if (a === 'ajustar') ajustar(itens[i]);
      else if (a === 'perda') perda(itens[i]);
      else if (a === 'historico') historico(itens[i]);
      else if (a === 'editar') editarInsumo(brutos[i]);
    })));
  }

  async function editarInsumo(ins) {
    const novo = !ins;
    let criadoId = null; // se a compra inicial falhar, não cadastra o insumo de novo ao tentar outra vez
    const campos = [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 80, largura: 'inteira', placeholder: 'Ex.: Frango inteiro cru' },
      { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', opcoes: st.cats, vazio: 'Sem categoria' },
      { nome: 'unidade', rotulo: 'Unidade de controle', tipo: 'select', obrigatorio: true, opcoes: UNIDADES_INSUMO, ajuda: 'Como você compra e conta este item.' },
      { nome: 'estoque_minimo', rotulo: 'Estoque mínimo', tipo: 'number', min: 0, ajuda: 'Abaixo disso o insumo aparece em alerta. 0 = sem alerta.' },
      { nome: 'fornecedor_id', rotulo: 'Fornecedor padrão', tipo: 'select', opcoes: st.forns.filter(f => f.ativo || f.id === ins?.fornecedor_id).map(f => ({ valor: f.id, rotulo: f.nome })), vazio: 'Nenhum' },
      ...(novo ? [
        { nome: 'saldo_inicial', rotulo: 'Saldo inicial (opcional)', tipo: 'number', min: 0, ajuda: 'Quanto você já tem hoje, na unidade escolhida.' },
        { nome: 'custo_inicial', rotulo: 'Custo por unidade', tipo: 'money', min: 0, ajuda: 'Lançado como uma compra inicial, sem fornecedor.',
          validar: (v, t) => (+t.saldo_inicial > 0 && !(v > 0) ? 'Informe o custo para lançar o saldo inicial.' : null) }
      ] : []),
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', linhas: 2 },
      { nome: 'ativo', rotulo: 'Ativo (aparece nas compras e na ficha técnica)', tipo: 'checkbox', largura: 'inteira' }
    ];
    const r = await formulario(campos, ins || { unidade: 'kg', estoque_minimo: 0, ativo: true }, {
      titulo: novo ? 'Novo insumo' : 'Editar insumo',
      sub: novo ? 'O saldo e o custo médio mudam depois só por compra ou ajuste.' : `Saldo atual: ${qtd(ins.estoque_atual, ins.unidade)} · custo médio ${brlU(ins.custo_medio)}. Para mudar, use Compras ou Ajustar.`,
      aoSalvar: async v => {
        const { saldo_inicial, custo_inicial, ...dados } = v;
        if (!novo) { await ctx.q('insumos').update(dados).eq('id', ins.id); return; }
        if (!criadoId) { const [l] = await ctx.q('insumos').insert(dados).select('id'); criadoId = l.id; }
        if (+saldo_inicial > 0) {
          await ctx.rpc('registrar_compra', { p: { fornecedor_id: null, data: hojeISO(), pago_do_caixa: false, observacao: 'Saldo inicial',
            itens: [{ insumo_id: criadoId, quantidade: +saldo_inicial, preco_unitario: +custo_inicial }] } });
        }
      }
    });
    if (!r) { if (criadoId) await recarregar(); return; }
    toast(novo ? (r.saldo_inicial > 0 ? 'Insumo cadastrado com o saldo inicial.' : 'Insumo cadastrado.') : 'Alterações salvas.');
    await recarregar();
  }

  // ---------------------------------------------------------------- Prontos
  const custoPronto = p => (+p.custo_pronto > 0 ? +p.custo_pronto : +p.custo || 0);
  const valorPronto = p => Math.max(+p.estoque_pronto || 0, 0) * custoPronto(p);

  function telaProntos(area) {
    const linhas = st.prontos.filter(p => p.ativo || +p.estoque_pronto);
    const total = linhas.reduce((a, p) => a + valorPronto(p), 0);
    area.innerHTML = `<section class="cartao justo">
      <div class="cartao-topo"><div><h2>Produtos prontos</h2><p class="sub">Assados produzidos em lote: a produção dá entrada aqui e a venda dá baixa.</p></div>
        <div class="cartao-acoes"><a class="btn sec peq" href="#/producao">${ico('chama', 'p')}Registrar produção</a></div></div>
      <div class="lista"></div></section>`;
    const tab = tabela([
      { titulo: 'Produto', principal: true, render: p => `<span class="forte">${esc(p.nome)}</span><small>${esc(p.categoria_nome || '')}${p.ativo ? '' : ' · inativo'}</small>` },
      { titulo: 'Em estoque', alinhar: 'dir', render: p => `<span class="forte ${+p.estoque_pronto < 0 ? 'perigo-t' : ''}">${esc(qtd(p.estoque_pronto, p.unidade_venda))}</span>` },
      { titulo: 'Custo do pronto', alinhar: 'dir', render: p => `${esc(brlU(custoPronto(p)))}<span class="g-por">/${esc(p.unidade_venda)}</span>${+p.custo_pronto > 0 ? '' : '<small>estimado pela ficha</small>'}` },
      { titulo: 'Valor', alinhar: 'dir', render: p => esc(brl(valorPronto(p))) },
      { titulo: 'Preço de venda', alinhar: 'dir', render: p => `${esc(brl(p.preco_venda))}<span class="g-por">/${esc(p.unidade_venda)}</span>` },
      { titulo: '', classe: 'acoes', alinhar: 'dir', render: () => botoesAcoes(false) }
    ], linhas, {
      classe: 'acoes-embaixo',
      aoClicar: p => historico(itemPronto(p)),
      vazio: 'Nenhum produto "produzido em lote". Assados como frango e costela aparecem aqui depois de cadastrados em Produtos.',
      rodape: linhas.length ? ['Total', '', '', esc(brl(total)), '', ''] : null
    });
    ligarAcoes(tab, linhas.map(itemPronto), linhas);
    $('.lista', area).append(tab);
  }

  // ---------------------------------------------------------------- Movimentos
  const mv = { de: somarDias(hojeISO(), -6), ate: hojeISO(), tipo: '', busca: '' };
  function telaMovimentos(area) {
    area.innerHTML = `<section class="cartao justo">
      <div class="cartao-topo"><div><h2>Movimentos do estoque</h2><p class="sub">Entradas (+) e saídas (−) de insumos e prontos, com o custo do momento.</p></div>
        <div class="cartao-acoes"><button class="btn sec peq" type="button" data-csv>${ico('baixar', 'p')}CSV</button></div></div>
      <div class="g-filtros">
        <label class="g-filtro-data"><span>De</span><input class="entrada" type="date" value="${mv.de}" data-de></label>
        <label class="g-filtro-data"><span>Até</span><input class="entrada" type="date" value="${mv.ate}" data-ate></label>
        <select class="entrada g-sel" aria-label="Tipo de movimento" data-tipo><option value="">Todos os tipos</option>
          ${Object.entries(TIPOS_MOV).map(([k, t]) => `<option value="${k}"${k === mv.tipo ? ' selected' : ''}>${esc(t.rotulo)}</option>`).join('')}</select>
        <div class="busca-campo cresce">${ico('busca', 'p')}<input class="entrada" type="search" placeholder="Filtrar por item" aria-label="Filtrar por item" value="${esc(mv.busca)}" data-busca></div>
      </div><div class="lista">${carregando('Carregando movimentos…')}</div></section>`;
    const lista = $('.lista', area);
    let linhas = [];
    const nomes = { insumo: new Map(st.insumos.map(i => [i.id, i])), produto: new Map(st.prontos.map(p => [p.id, p])) };
    const buscar = async () => {
      lista.innerHTML = carregando('Carregando movimentos…');
      try {
        if (mv.ate < mv.de) throw new Error('A data final é anterior à inicial.');
        let b = ctx.q('movimentos_estoque').select('*')
          .gte('data_hora', new Date(`${mv.de}T00:00:00-03:00`).toISOString())
          .lt('data_hora', new Date(`${somarDias(mv.ate, 1)}T00:00:00-03:00`).toISOString());
        if (mv.tipo) b = b.eq('tipo', mv.tipo);
        const brutos = await b.order('data_hora', { ascending: false }).order('id', { ascending: false }).limit(1000);
        // produtos de controle "venda" não estão em st.prontos: busca os nomes que faltarem
        const faltam = [...new Set(brutos.filter(m => m.produto_id && !nomes.produto.has(m.produto_id)).map(m => m.produto_id))];
        if (faltam.length) (await ctx.q('produtos').select('id,nome,unidade_venda').in('id', faltam)).forEach(p => nomes.produto.set(p.id, p));
        linhas = brutos.map(m => {
          const ehIns = !!m.insumo_id, it = ehIns ? nomes.insumo.get(m.insumo_id) : nomes.produto.get(m.produto_id);
          return { ...m, item: it?.nome || '(excluído)', unidade: ehIns ? it?.unidade || 'un' : it?.unidade_venda || 'un', origemTipo: ehIns ? 'Insumo' : 'Pronto', valor: +m.quantidade * +m.custo_unitario };
        });
        desenhar();
      } catch (e) { lista.innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
    };
    const desenhar = () => {
      const t = mv.busca.trim().toLowerCase();
      const vis = linhas.filter(m => !t || m.item.toLowerCase().includes(t));
      const ent = vis.filter(m => m.valor > 0).reduce((a, m) => a + m.valor, 0), sai = vis.filter(m => m.valor < 0).reduce((a, m) => a + m.valor, 0);
      lista.replaceChildren(tabela([
        { titulo: 'Data', render: m => `<span class="num">${esc(dataHora(m.data_hora))}</span>` },
        { titulo: 'Item', principal: true, render: m => `<span class="forte">${esc(m.item)}</span><small>${m.origemTipo}</small>` },
        { titulo: 'Tipo', render: m => selo(TIPOS_MOV[m.tipo]?.rotulo || m.tipo, TIPOS_MOV[m.tipo]?.selo || '') },
        { titulo: 'Quantidade', alinhar: 'dir', render: m => `<span class="forte ${+m.quantidade < 0 ? 'perigo-t' : 'ok-t'}">${+m.quantidade > 0 ? '+' : ''}${esc(qtd(m.quantidade, m.unidade))}</span>` },
        { titulo: 'Custo unit.', alinhar: 'dir', render: m => esc(brlU(m.custo_unitario)) },
        { titulo: 'Valor', alinhar: 'dir', render: m => esc(brl(m.valor)) },
        { titulo: 'Observação', render: m => `<span class="mudo">${esc(m.observacao || '')}</span>` }
      ], vis, {
        vazio: 'Nenhum movimento no período.',
        rodape: vis.length ? [`${vis.length} movimentos${linhas.length >= 1000 ? ' (limite)' : ''}`, '', '', '', '', `<span class="ok-t">+${esc(brl(ent))}</span><small class="perigo-t">${esc(brl(sai))}</small>`, ''] : null
      }));
    };
    $('[data-de]', area).addEventListener('change', e => { if (e.target.value) { mv.de = e.target.value; buscar(); } });
    $('[data-ate]', area).addEventListener('change', e => { if (e.target.value) { mv.ate = e.target.value; buscar(); } });
    $('[data-tipo]', area).addEventListener('change', e => { mv.tipo = e.target.value; buscar(); });
    $('[data-busca]', area).addEventListener('input', debounce(e => { mv.busca = e.target.value; desenhar(); }, 150));
    $('[data-csv]', area).addEventListener('click', () => {
      if (!linhas.length) return toast('Nada para exportar no período.', 'info');
      baixar(`movimentos-estoque-${mv.de}-a-${mv.ate}.csv`, paraCSV(linhas.map(m => ({
        data_hora: dataHora(m.data_hora), item: m.item, tipo_item: m.origemTipo, movimento: TIPOS_MOV[m.tipo]?.rotulo || m.tipo,
        quantidade: +m.quantidade, unidade: m.unidade, custo_unitario: +m.custo_unitario, valor: Math.round(m.valor * 100) / 100, observacao: m.observacao || ''
      }))), 'text/csv');
    });
    buscar();
  }

  // ---------------------------------------------------------------- ações (insumo ou pronto)
  const passo = u => (casasUn(u) ? ', com vírgula para as frações' : '');
  async function ajustar(it) {
    const r = await formulario([
      { nome: 'nova_quantidade', rotulo: 'Quantidade contada', tipo: 'number', sufixo: it.unidade, obrigatorio: true, min: 0, largura: 'inteira',
        ajuda: `No sistema: ${qtd(it.saldo, it.unidade)}. Informe o que você contou${passo(it.unidade)}.` },
      { nome: 'observacao', rotulo: 'Motivo', largura: 'inteira', maxlength: 200, placeholder: 'Ex.: contagem do fim do mês' }
    ], { observacao: 'Inventário' }, {
      titulo: `Ajustar ${it.nome}`, sub: 'Inventário: a diferença entra como movimento de ajuste, ao custo atual.', salvarTexto: 'Ajustar', largura: 'estreito',
      aoSalvar: v => ctx.rpc('ajustar_estoque', { p: { [it.tipo === 'insumo' ? 'insumo_id' : 'produto_id']: it.id, nova_quantidade: v.nova_quantidade, observacao: v.observacao || 'Inventário' } })
    });
    if (!r) return;
    const dif = r.nova_quantidade - it.saldo;
    toast(Math.abs(dif) < 1e-9 ? 'Contagem confere com o sistema.' : `${it.nome}: ${qtd(r.nova_quantidade, it.unidade)} (${dif > 0 ? '+' : ''}${qtd(dif, it.unidade)}).`);
    await recarregar();
  }

  async function perda(it) {
    const r = await formulario([
      { nome: 'quantidade', rotulo: 'Quantidade perdida', tipo: 'number', sufixo: it.unidade, obrigatorio: true, min: 0, largura: 'inteira',
        validar: v => (v > 0 ? null : 'Informe uma quantidade maior que zero.'), ajuda: `Em estoque: ${qtd(it.saldo, it.unidade)}. Custo atual: ${brlU(it.custo)} por ${it.unidade}.` },
      { nome: 'observacao', rotulo: 'Motivo', largura: 'inteira', maxlength: 200, placeholder: 'Ex.: queimou, venceu, caiu no chão' }
    ], {}, {
      titulo: `Perda de ${it.nome}`, sub: 'Baixa o estoque e entra como perda no resultado.', salvarTexto: 'Registrar perda', largura: 'estreito',
      aoSalvar: v => ctx.rpc('registrar_perda', { p: { [it.tipo === 'insumo' ? 'insumo_id' : 'produto_id']: it.id, quantidade: v.quantidade, observacao: v.observacao } })
    });
    if (!r) return;
    toast(`Perda registrada: ${qtd(r.quantidade, it.unidade)} (${brl(r.quantidade * it.custo)}).`);
    await recarregar();
  }

  function historico(it) {
    const corpo = h('div', { html: carregando('Carregando histórico…') });
    modal({
      titulo: it.nome, sub: `Saldo atual: ${qtd(it.saldo, it.unidade)} · custo ${brlU(it.custo)}/${it.unidade} · últimos 100 movimentos`, largura: 'largo', corpo,
      acoes: [{ rotulo: 'Ajustar', valor: 'ajustar', tipo: 'sec' }, { rotulo: 'Registrar perda', valor: 'perda', tipo: 'sec' }, { rotulo: 'Fechar', valor: null }],
      aoAbrir: async () => {
        try {
          const l = await ctx.q('movimentos_estoque').select('*').eq(it.tipo === 'insumo' ? 'insumo_id' : 'produto_id', it.id)
            .order('data_hora', { ascending: false }).order('id', { ascending: false }).limit(100);
          corpo.replaceChildren(tabela([
            { titulo: 'Data', render: m => `<span class="num">${esc(dataHora(m.data_hora))}</span>` },
            { titulo: 'Tipo', principal: true, render: m => selo(TIPOS_MOV[m.tipo]?.rotulo || m.tipo, TIPOS_MOV[m.tipo]?.selo || '') },
            { titulo: 'Quantidade', alinhar: 'dir', render: m => `<span class="forte ${+m.quantidade < 0 ? 'perigo-t' : 'ok-t'}">${+m.quantidade > 0 ? '+' : ''}${esc(qtd(m.quantidade, it.unidade))}</span>` },
            { titulo: 'Custo unit.', alinhar: 'dir', render: m => esc(brlU(m.custo_unitario)) },
            { titulo: 'Observação', render: m => `<span class="mudo">${esc(m.observacao || '')}</span>` }
          ], l, { vazio: 'Nenhum movimento ainda.' }));
        } catch (e) { corpo.innerHTML = erroHTML(e); }
      }
    }).then(v => { if (v === 'ajustar') ajustar(it); else if (v === 'perda') perda(it); });
  }

  // ---------------------------------------------------------------- partida
  try { await carregar(); }
  catch (e) { el.innerHTML = erroHTML(e); return; }
  const nBaixo = st.insumos.filter(i => i.ativo && i.abaixo_minimo).length;
  abas($('#e-abas', el), ABAS.map(a => (a.id === 'insumos' && nBaixo ? { ...a, cont: nBaixo } : a)), abrir, { inicial: ctx.query.get('aba') || 'insumos' });
}
