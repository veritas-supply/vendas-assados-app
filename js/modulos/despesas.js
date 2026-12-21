/* Despesas: lançamentos do mês (fixas e variáveis), totais por categoria e geração das fixas recorrentes.
   pago_do_caixa só na criação: o trigger do banco liga a despesa ao caixa aberto (e recusa se não houver). */
import { $, $$, esc, ico, selo, brl, pct, dataCurta, hojeISO, toast, confirmar, formulario, tabela, carregando, kpi, ocupado } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { rosca } from '../graficos.js';
import { categorias, seletorMes, inicioMes, fimMes, nomeMes, erroHTML } from '../gestao.js';

export const titulo = 'Despesas';

let mesEscolhido = inicioMes(hojeISO());

export async function render(el, ctx) {
  el.classList.add('g-tela');
  let cats = [], linhas = [], filtro = 'todas';
  el.innerHTML = `<div class="pg-cab"><span id="d-mes"></span>
      <div class="pg-acoes"><button class="btn sec" type="button" id="d-gerar" title="Copia as despesas recorrentes do último mês em que existirem">${ico('atualizar', 'p')}Gerar fixas do mês</button>
      <button class="btn" type="button" id="d-nova">${ico('mais', 'p')}Nova despesa</button></div></div>
    <div class="kpis" id="d-kpis"></div>
    <div class="grade">
      <section class="cartao justo c8"><div class="cartao-topo"><div><h2 id="d-tit">Despesas</h2><p class="sub">Aluguel, luz, gás, DAS, manutenção… tudo o que não é mercadoria.</p></div>
          <div class="seg" role="group" aria-label="Tipo de despesa" id="d-filtro">
            <button type="button" data-f="todas" aria-pressed="true">Todas</button><button type="button" data-f="fixa" aria-pressed="false">Fixas</button><button type="button" data-f="variavel" aria-pressed="false">Variáveis</button></div></div>
        <div id="d-lista">${carregando()}</div></section>
      <div class="c4 pilha">
        <section class="cartao"><div class="cartao-topo"><div><h2>Por categoria</h2></div></div><div id="d-rosca"></div></section>
        <section class="cartao"><div class="cartao-topo"><div><h2>Fixas × variáveis</h2><p class="sub">Todas entram no lucro dos Resultados; as fixas também no ponto de equilíbrio.</p></div></div><div id="d-tipos"></div></section>
      </div>
    </div>`;
  $('#d-mes', el).append(seletorMes(mesEscolhido, v => { mesEscolhido = v; carregar(); }));

  async function carregar() {
    $('#d-tit', el).textContent = `Despesas de ${nomeMes(mesEscolhido)}`;
    $('#d-lista', el).innerHTML = carregando();
    try {
      [cats, linhas] = await Promise.all([
        cats.length ? cats : categorias(ctx, 'despesa'),
        ctx.q('despesas').select('*, categorias(nome)').gte('data', mesEscolhido).lte('data', fimMes(mesEscolhido)).order('data', { ascending: false }).order('id', { ascending: false })
      ]);
      resumo(); desenhar();
    } catch (e) { $('#d-lista', el).innerHTML = `<div class="g-pad">${erroHTML(e)}</div>`; }
  }

  function resumo() {
    const soma = l => l.reduce((a, d) => a + +d.valor, 0);
    const total = soma(linhas), fixas = soma(linhas.filter(d => d.tipo === 'fixa')), varis = total - fixas;
    const aPagar = linhas.filter(d => !d.pago);
    $('#d-kpis', el).innerHTML = [
      kpi({ rotulo: 'Total do mês', valor: brl(total), sub: `${linhas.length} lançamentos`, destaque: true }),
      kpi({ rotulo: 'Fixas', valor: brl(fixas), sub: total ? `${pct(fixas / total * 100, 0)} do total` : '—' }),
      kpi({ rotulo: 'Variáveis', valor: brl(varis), sub: total ? `${pct(varis / total * 100, 0)} do total` : '—' }),
      kpi({ rotulo: 'A pagar', valor: brl(soma(aPagar)), sub: aPagar.length ? `${aPagar.length} em aberto` : 'Tudo pago' })
    ].join('');
    const porCat = {};
    linhas.forEach(d => { const n = d.categorias?.nome || 'Sem categoria'; porCat[n] = (porCat[n] || 0) + +d.valor; });
    rosca($('#d-rosca', el), Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([rotulo, valor]) => ({ rotulo, valor })),
      { centro: { valor: brl(total).replace(/,\d\d$/, ''), rotulo: 'no mês' }, tamanho: 160 });
    const pf = total ? fixas / total * 100 : 0;
    $('#d-tipos', el).innerHTML = total ? `<div class="g-duas" role="img" aria-label="Fixas ${pct(pf, 0)}, variáveis ${pct(100 - pf, 0)}">
        <span style="flex-basis:${pf}%;background:var(--g5)"></span><span style="flex-basis:${100 - pf}%;background:var(--g2)"></span></div>
      <dl class="lista-def mt-2"><dt><i class="g-pt" style="background:var(--g5)"></i>Fixas</dt><dd>${esc(brl(fixas))}</dd>
        <dt><i class="g-pt" style="background:var(--g2)"></i>Variáveis</dt><dd>${esc(brl(varis))}</dd></dl>` : '<div class="graf-vazio">Sem despesas no mês.</div>';
  }

  function desenhar() {
    const vis = linhas.filter(d => filtro === 'todas' || d.tipo === filtro);
    const tab = tabela([
      { titulo: 'Dia', render: d => `<span class="num">${esc(dataCurta(d.data))}</span>` },
      { titulo: 'Descrição', principal: true, render: d => `<span class="forte">${esc(d.descricao)}</span>${d.recorrente ? `<span class="g-ic-rec" title="Recorrente: repete todo mês">${ico('atualizar', 'p')}</span>` : ''}<small>${esc([d.categorias?.nome || 'Sem categoria', d.observacao].filter(Boolean).join(' · '))}</small>` },
      { titulo: 'Tipo', render: d => (d.tipo === 'fixa' ? selo('Fixa', 'info') : selo('Variável', '')) },
      { titulo: 'Situação', render: d => (d.pago ? (d.pago_do_caixa ? selo('Paga do caixa', 'alerta') : selo('Paga', 'ok')) : selo('A pagar', 'perigo')) },
      { titulo: 'Valor', alinhar: 'dir', render: d => `<span class="forte">${esc(brl(d.valor))}</span>` },
      { titulo: '', classe: 'acoes', alinhar: 'dir', render: d => `<div class="acoes-linha">${d.pago ? '' : `<button class="btn fantasma btn-ic peq" type="button" data-pg aria-label="Marcar como paga" title="Marcar como paga">${ico('ok', 'p')}</button>`}
          <button class="btn fantasma btn-ic peq" type="button" data-ed aria-label="Editar" title="Editar">${ico('editar', 'p')}</button>
          <button class="btn fantasma perigo btn-ic peq" type="button" data-ex aria-label="Excluir" title="Excluir">${ico('lixo', 'p')}</button></div>` }
    ], vis, {
      aoClicar: d => editar(d),
      vazio: linhas.length ? 'Nenhuma despesa deste tipo no mês.' : `Nenhuma despesa em ${nomeMes(mesEscolhido)}. Lance uma nova ou gere as fixas recorrentes.`,
      rodape: vis.length ? ['', 'Total', '', '', esc(brl(vis.reduce((a, d) => a + +d.valor, 0))), ''] : null
    });
    $$('tbody tr', tab).forEach((tr, i) => {
      $('[data-ed]', tr)?.addEventListener('click', () => editar(vis[i]));
      $('[data-ex]', tr)?.addEventListener('click', () => excluir(vis[i]));
      $('[data-pg]', tr)?.addEventListener('click', e => ocupado(e.currentTarget, async () => {
        try { await ctx.q('despesas').update({ pago: true }).eq('id', vis[i].id); toast('Despesa marcada como paga.'); carregar(); }
        catch (err) { toast(mensagemErro(err), 'erro'); }
      }));
    });
    $('#d-lista', el).replaceChildren(tab);
  }

  async function editar(d) {
    const nova = !d;
    const hoje = hojeISO();
    const padrao = { data: mesEscolhido === inicioMes(hoje) ? hoje : mesEscolhido, tipo: 'variavel', pago: true, pago_do_caixa: false, recorrente: false };
    const campos = [
      { nome: 'descricao', rotulo: 'Descrição', obrigatorio: true, maxlength: 120, largura: 'inteira', placeholder: 'Ex.: Aluguel do ponto, conta de luz, gás' },
      { nome: 'valor', rotulo: 'Valor', tipo: 'money', obrigatorio: true, min: 0, validar: v => (v > 0 ? null : 'Informe um valor maior que zero.') },
      { nome: 'data', rotulo: 'Data (competência)', tipo: 'date', obrigatorio: true, ajuda: 'O mês em que a despesa conta no resultado.' },
      { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', opcoes: cats, vazio: 'Sem categoria' },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', obrigatorio: true, opcoes: [['fixa', 'Fixa (todo mês: aluguel, luz, DAS)'], ['variavel', 'Variável (eventual)']] },
      { nome: 'recorrente', rotulo: 'Repetir todo mês (usada em "Gerar fixas do mês")', tipo: 'checkbox', largura: 'inteira' },
      { nome: 'pago', rotulo: 'Já está paga', tipo: 'checkbox', largura: 'inteira' },
      ...(nova ? [{ nome: 'pago_do_caixa', rotulo: 'Paguei com dinheiro do caixa', tipo: 'checkbox', largura: 'inteira', visivel: v => v.pago !== false,
        ajuda: 'Sai do caixa aberto agora e entra no fechamento. Precisa haver um caixa aberto; depois de salvar não dá para mudar.' }] : []),
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', linhas: 2, maxlength: 300 }
    ];
    const r = await formulario(campos, d || padrao, {
      titulo: nova ? 'Nova despesa' : 'Editar despesa',
      sub: !nova && d.pago_do_caixa ? 'Esta despesa foi paga com dinheiro do caixa.' : '',
      aoSalvar: async v => {
        if (!nova) { await ctx.q('despesas').update(v).eq('id', d.id); return; }
        const dados = { ...v, pago_do_caixa: !!(v.pago && v.pago_do_caixa) };
        await ctx.q('despesas').insert(dados);
      }
    });
    if (!r) return;
    toast(nova ? 'Despesa lançada.' : 'Alterações salvas.');
    if (r.data && inicioMes(r.data) !== mesEscolhido) {
      mesEscolhido = inicioMes(r.data);
      $('#d-mes', el).replaceChildren(seletorMes(mesEscolhido, v => { mesEscolhido = v; carregar(); }));
    }
    carregar();
  }

  async function excluir(d) {
    if (!await confirmar(`Excluir "${d.descricao}" de ${brl(d.valor)}?${d.pago_do_caixa ? ' Ela foi paga do caixa: o valor volta para o esperado do caixa.' : ''}`, { titulo: 'Excluir despesa', perigo: true, sim: 'Excluir' })) return;
    try { await ctx.q('despesas').delete().eq('id', d.id); toast('Despesa excluída.'); carregar(); }
    catch (e) { toast(mensagemErro(e), 'erro'); }
  }

  $('#d-nova', el).addEventListener('click', () => editar(null));
  $('#d-gerar', el).addEventListener('click', e => ocupado(e.currentTarget, async () => {
    try {
      const n = await ctx.rpc('gerar_fixas_do_mes', { p_mes: mesEscolhido });
      if (n > 0) toast(`${n} ${n === 1 ? 'despesa recorrente criada' : 'despesas recorrentes criadas'} em ${nomeMes(mesEscolhido)}, como "a pagar".`);
      else toast(`Nada a gerar: as recorrentes já estão em ${nomeMes(mesEscolhido)} ou não há recorrentes nos meses anteriores.`, 'info', 5000);
      carregar();
    } catch (err) { toast(mensagemErro(err), 'erro'); }
  }));
  $$('#d-filtro [data-f]', el).forEach(b => b.addEventListener('click', () => {
    filtro = b.dataset.f;
    $$('#d-filtro [data-f]', el).forEach(x => x.setAttribute('aria-pressed', x === b));
    desenhar();
  }));
  carregar();
}

