/* Resultados: receita, custos, despesas e lucro por dia/semana/mês, DRE simples, ranking ABC,
   recebimentos por forma e ponto de equilíbrio do mês. RPCs: resultado, ranking_produtos, pagamentos_periodo. */
import { $, $$, esc, ico, selo, brl, num, pct, qtd, data, dataCurta, diaSemana, hojeISO, somarDias, toast, tabela, carregando,
  kpi, baixar, paraCSV } from '../ui.js';
import { barras, rosca } from '../graficos.js';
import { inicioMes, fimMes, somarMeses, nomeMes, mesCurto, erroHTML } from '../gestao.js';

export const titulo = 'Resultados';

const AGRUP = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']];
const st = { agrupar: 'dia', dias: 30, de: null, ate: null }; // de/ate preenchidos = intervalo personalizado

const segundaDe = iso => { const d = new Date(iso + 'T12:00:00'); return somarDias(iso, -((d.getDay() + 6) % 7)); };
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

function periodo() {
  const hoje = hojeISO();
  if (st.de && st.ate) return { ini: st.de, fim: st.ate, personalizado: true };
  if (st.agrupar === 'semana') return { ini: somarDias(segundaDe(hoje), -77), fim: hoje };
  if (st.agrupar === 'mes') return { ini: somarMeses(hoje, -11), fim: hoje };
  return { ini: somarDias(hoje, -(st.dias - 1)), fim: hoje };
}
function anterior({ ini, fim, personalizado }) {
  if (!personalizado && st.agrupar === 'mes') return { ini: somarMeses(ini, -12), fim: somarDias(ini, -1) };
  const n = diasEntre(ini, fim) + 1;
  return { ini: somarDias(ini, -n), fim: somarDias(ini, -1) };
}
const rotulo = per => (st.agrupar === 'mes' ? mesCurto(per) : dataCurta(per));
const somar = (l, k) => l.reduce((a, r) => a + (+r[k] || 0), 0);
function totais(l) {
  const t = Object.fromEntries(['vendas_qtd', 'receita', 'descontos', 'taxas', 'cmv', 'perdas', 'despesas', 'lucro'].map(k => [k, somar(l, k)]));
  t.mc = t.receita - t.taxas - t.cmv - t.perdas;
  t.margem = t.receita ? t.lucro / t.receita * 100 : null;
  return t;
}
const variacao = (a, b) => (b ? (a - b) / Math.abs(b) * 100 : null);

export async function render(el, ctx) {
  el.classList.add('g-tela');
  el.innerHTML = `<div class="g-res-barra">
      <div class="seg" role="group" aria-label="Agrupar por" id="r-agr">${AGRUP.map(([v, r]) => `<button type="button" data-a="${v}" aria-pressed="${v === st.agrupar}">${r}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Quantos dias" id="r-dias"><button type="button" data-d="14">14 dias</button><button type="button" data-d="30">30 dias</button></div>
      <button type="button" class="chip" id="r-pers" aria-expanded="false">${ico('agenda', 'p')}<span id="r-per-txt"></span></button>
      <span class="esp"></span>
      <button type="button" class="btn sec peq" id="r-csv">${ico('baixar', 'p')}Exportar CSV</button>
    </div>
    <form class="g-res-pers" id="r-form" hidden>
      <label class="g-filtro-data"><span>De</span><input class="entrada" type="date" name="de" required></label>
      <label class="g-filtro-data"><span>Até</span><input class="entrada" type="date" name="ate" required></label>
      <button class="btn peq" type="submit">Aplicar</button><button class="btn fantasma peq" type="button" id="r-limpar">Voltar ao padrão</button>
    </form>
    <div id="r-corpo">${carregando('Calculando resultados…')}</div>`;

  let linhas = [];
  const corpo = $('#r-corpo', el);

  function barraFiltros() {
    $$('#r-agr [data-a]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.a === st.agrupar));
    $('#r-dias', el).hidden = st.agrupar !== 'dia' || !!st.de;
    $$('#r-dias [data-d]', el).forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === st.dias));
    const p = periodo();
    $('#r-per-txt', el).textContent = `${data(p.ini)} a ${data(p.fim)}`;
    $('#r-pers', el).setAttribute('aria-pressed', !!st.de);
  }

  async function carregar() {
    barraFiltros();
    corpo.innerHTML = carregando('Calculando resultados…');
    const p = periodo(), a = anterior(p), hoje = hojeISO(), mIni = inicioMes(hoje);
    try {
      const [res, ant, rank, pags, mesAtual, fixas, despPer] = await Promise.all([
        ctx.rpc('resultado', { p_inicio: p.ini, p_fim: p.fim, p_agrupar: st.agrupar }),
        ctx.rpc('resultado', { p_inicio: a.ini, p_fim: a.fim, p_agrupar: 'mes' }),
        ctx.rpc('ranking_produtos', { p_inicio: p.ini, p_fim: p.fim }),
        ctx.rpc('pagamentos_periodo', { p_inicio: p.ini, p_fim: p.fim }),
        ctx.rpc('resultado', { p_inicio: mIni, p_fim: hoje, p_agrupar: 'mes' }),
        ctx.q('despesas').select('valor').eq('tipo', 'fixa').gte('data', mIni).lte('data', fimMes(mIni)),
        ctx.q('despesas').select('valor,tipo').gte('data', p.ini).lte('data', p.fim)
      ]);
      linhas = res || [];
      const t = totais(linhas);
      t.fixas = somar(despPer.filter(d => d.tipo === 'fixa'), 'valor');
      t.variaveis = t.despesas - t.fixas;
      desenhar({ p, a, t, tA: totais(ant || []), rank: rank || [], pags: pags || [], tM: totais(mesAtual || []), fixasMes: somar(fixas, 'valor'), mIni });
    } catch (e) { corpo.innerHTML = erroHTML(e); }
  }

  function desenhar({ p, t, tA, rank, pags, tM, fixasMes, mIni }) {
    const d = (k, inv) => ({ delta: variacao(t[k], tA[k]), deltaInvertido: !!inv });
    const pp = t.margem !== null && tA.margem !== null ? t.margem - tA.margem : null;
    corpo.innerHTML = `<div class="kpis g-kpis-res">
        ${kpi({ rotulo: 'Receita', valor: brl(t.receita), sub: `${num(t.vendas_qtd)} vendas · ticket ${brl(t.vendas_qtd ? t.receita / t.vendas_qtd : 0)}`, ...d('receita') })}
        ${kpi({ rotulo: 'Custo do vendido', valor: brl(t.cmv), sub: t.receita ? `${pct(t.cmv / t.receita * 100, 1)} da receita` : 'insumos dos produtos', ...d('cmv', true) })}
        ${kpi({ rotulo: 'Taxas', valor: brl(t.taxas), sub: 'maquininha', ...d('taxas', true) })}
        ${kpi({ rotulo: 'Perdas', valor: brl(t.perdas), sub: 'ao custo', ...d('perdas', true) })}
        ${kpi({ rotulo: 'Despesas', valor: brl(t.despesas), sub: `fixas ${brl(t.fixas)} · var. ${brl(t.variaveis)}`, ...d('despesas', true) })}
        ${kpi({ rotulo: 'Lucro', valor: brl(t.lucro), sub: 'já descontadas as despesas', ...d('lucro'), destaque: true })}
        ${kpi({ rotulo: 'Margem', valor: t.margem === null ? '—' : pct(t.margem, 1),
          sub: pp === null ? 'lucro ÷ receita' : `<span class="delta ${pp >= 0 ? 'sobe' : 'desce'}">${ico(pp >= 0 ? 'sobe' : 'desce')}${num(Math.abs(pp), 1)} p.p.</span>` })}
      </div>
      <div class="grade">
        <section class="cartao c8"><div class="cartao-topo"><div><h2>Receita, custos, despesas e lucro</h2><p class="sub">Por ${st.agrupar === 'dia' ? 'dia' : st.agrupar === 'semana' ? 'semana (a partir de segunda)' : 'mês'} · custos = custo dos produtos vendidos + taxas + perdas${st.agrupar !== 'mes' ? ' · cada despesa conta na data dela (o aluguel aparece inteiro no dia do vencimento)' : ''}</p></div></div>
          <div id="r-graf"></div></section>
        <section class="cartao c4"><div class="cartao-topo"><div><h2>Ponto de equilíbrio</h2><p class="sub">${esc(nomeMes(mIni))}</p></div></div><div id="r-pe"></div></section>
        <section class="cartao c6"><div class="cartao-topo"><div><h2>Demonstrativo (DRE)</h2><p class="sub">${esc(data(p.ini))} a ${esc(data(p.fim))}</p></div></div><div id="r-dre"></div></section>
        <section class="cartao c6"><div class="cartao-topo"><div><h2>Recebimentos por forma</h2><p class="sub">Taxas no período: ${esc(brl(somar(pags, 'taxas')))}</p></div></div><div id="r-pags"></div></section>
        <section class="cartao justo c12"><div class="cartao-topo"><div><h2>Ranking de produtos</h2><p class="sub">Curva ABC: A = produtos que somam os primeiros 80% do faturamento, B = até 95%, C = o resto.</p></div></div><div id="r-rank"></div></section>
      </div>`;

    barras($('#r-graf', corpo), {
      categorias: linhas.map(l => rotulo(l.periodo)),
      series: [
        { nome: 'Receita', cor: 'var(--c-receita)', valores: linhas.map(l => +l.receita) },
        { nome: 'Custos', cor: 'var(--c-custo)', valores: linhas.map(l => +l.cmv + +l.taxas + +l.perdas) },
        { nome: 'Despesas', cor: 'var(--c-despesa)', valores: linhas.map(l => +l.despesas) },
        { nome: 'Lucro', cor: 'var(--c-lucro)', valores: linhas.map(l => +l.lucro) }
      ],
      altura: 280
    });

    // DRE
    const sobre = v => (t.receita ? pct(v / t.receita * 100, 1) : '—');
    const dre = [
      ['Vendas brutas', t.receita + t.descontos, ''],
      ['(−) Descontos concedidos', -t.descontos, 'sub'],
      ['= Receita', t.receita, 'total'],
      ['(−) Taxas de pagamento', -t.taxas, 'sub'],
      ['(−) Custo dos produtos vendidos', -t.cmv, 'sub'],
      ['(−) Perdas', -t.perdas, 'sub'],
      ['= Margem de contribuição', t.mc, 'total'],
      ['(−) Despesas fixas', -t.fixas, 'sub'],
      ['(−) Despesas variáveis', -t.variaveis, 'sub'],
      ['= Lucro', t.lucro, 'final']
    ];
    $('#r-dre', corpo).innerHTML = `<table class="tab g-dre"><thead><tr><th scope="col"></th><th scope="col" class="dir">Valor</th><th scope="col" class="dir">% receita</th></tr></thead><tbody>
      ${dre.map(([r, v, c]) => { v = Math.abs(v) < 0.005 ? 0 : v; return `<tr class="${c}"><td>${esc(r)}</td><td class="dir ${v < 0 && c === 'final' ? 'perigo-t' : ''}">${esc(brl(v))}</td><td class="dir mudo">${esc(sobre(v))}</td></tr>`; }).join('')}
      </tbody></table><p class="nota mt-1">As despesas entram no lucro pela data de cada uma, pagas ou a pagar, inclusive as criadas em "Gerar fixas do mês". Os descontos já estão fora da receita. ${num(t.vendas_qtd)} vendas, ticket médio de ${esc(brl(t.vendas_qtd ? t.receita / t.vendas_qtd : 0))}.</p>`;

    // recebimentos
    const tipos = { dinheiro: 'var(--g3)', pix: 'var(--g1)', cartao: 'var(--g5)', outro: 'var(--g6)' };
    const usadas = {};
    rosca($('#r-pags', corpo), pags.map(x => {
      const base = tipos[x.tipo] || 'var(--g6)';
      const cor = usadas[base] ? ['var(--g2)', 'var(--g4)', 'var(--g6)'][usadas[base]++ % 3] : (usadas[base] = 1, base);
      return { rotulo: `${x.forma_nome} (${x.qtd})`, valor: +x.valor, cor };
    }), { centro: { valor: brl(somar(pags, 'valor')).replace(/,\d\d$/, ''), rotulo: 'recebido' }, tamanho: 170 });

    // ranking
    const corABC = { A: 'ok', B: 'alerta', C: '' };
    $('#r-rank', corpo).replaceChildren(tabela([
      { titulo: 'Classe', render: r => selo(r.classe_abc, `${corABC[r.classe_abc]} sem-ponto g-abc`) },
      { titulo: 'Produto', principal: true, render: r => `<span class="forte">${esc(r.nome)}</span>` },
      { titulo: 'Quantidade', alinhar: 'dir', render: r => esc(qtd(r.quantidade, r.unidade)) },
      { titulo: 'Faturamento', alinhar: 'dir', render: r => `<span class="forte">${esc(brl(r.faturamento))}</span>` },
      { titulo: 'Participação', alinhar: 'dir', render: r => `<span class="g-part"><span class="g-part-b"><i style="width:${Math.min(100, +r.participacao_pct)}%"></i></span>${esc(pct(r.participacao_pct, 1))}</span>` },
      { titulo: 'Custo', alinhar: 'dir', render: r => esc(brl(r.custo)) },
      { titulo: 'Lucro bruto', alinhar: 'dir', render: r => `<span class="${+r.lucro < 0 ? 'perigo-t' : ''}">${esc(brl(r.lucro))}</span>` },
      { titulo: 'Margem', alinhar: 'dir', render: r => (r.margem_pct === null ? '—' : esc(pct(r.margem_pct, 1))) }
    ], rank, { vazio: 'Nenhuma venda no período.' }));

    // ponto de equilíbrio do mês atual
    const mcPct = tM.receita > 0 ? tM.mc / tM.receita : t.receita > 0 ? t.mc / t.receita : 0;
    const pe = $('#r-pe', corpo);
    if (!(fixasMes > 0)) {
      pe.innerHTML = `<p class="nota">Nenhuma despesa fixa lançada neste mês. <a class="link" href="#/despesas">Lance as fixas</a> (ou use "Gerar fixas do mês") para calcular o ponto de equilíbrio.</p>`;
    } else if (!(mcPct > 0)) {
      pe.innerHTML = `<p class="nota">Sem margem de contribuição positiva ainda: venda algo ou revise os preços.</p>`;
    } else {
      const meta = fixasMes / mcPct, vendido = tM.receita, falta = Math.max(0, meta - vendido);
      const prog = Math.min(100, vendido / meta * 100);
      const hoje = hojeISO(), restam = diasEntre(hoje, fimMes(hoje)) + 1;
      pe.innerHTML = `<div class="g-pe-meta"><span>Precisa vender</span><b>${esc(brl(meta))}</b><small>no mês para pagar ${esc(brl(fixasMes))} de despesas fixas com margem de contribuição de ${esc(pct(mcPct * 100, 1))}</small></div>
        <div class="g-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(prog)}" aria-label="Progresso até o ponto de equilíbrio"><i style="width:${prog}%" class="${prog >= 100 ? 'ok' : ''}"></i></div>
        <div class="linha entre pequeno mt-1"><span>Vendido: <b>${esc(brl(vendido))}</b></span><span class="mudo">${esc(pct(prog, 0))}</span></div>
        ${falta > 0 ? `<div class="aviso alerta mt-2">${ico('alerta')}<span>Faltam <b>${esc(brl(falta))}</b>: cerca de <b>${esc(brl(falta / restam))}</b> por dia nos ${restam} ${restam === 1 ? 'dia que resta' : 'dias que restam'}.</span></div>`
          : `<div class="aviso ok mt-2">${ico('okCirculo')}<span>Ponto de equilíbrio atingido! Daqui para a frente, a margem de contribuição vira lucro.</span></div>`}`;
    }
  }

  // eventos
  $$('#r-agr [data-a]', el).forEach(b => b.addEventListener('click', () => { st.agrupar = b.dataset.a; carregar(); }));
  $$('#r-dias [data-d]', el).forEach(b => b.addEventListener('click', () => { st.dias = +b.dataset.d; carregar(); }));
  const form = $('#r-form', el);
  $('#r-pers', el).addEventListener('click', e => {
    form.hidden = !form.hidden; e.currentTarget.setAttribute('aria-expanded', !form.hidden);
    if (!form.hidden) { const p = periodo(); form.de.value = p.ini; form.ate.value = p.fim; form.de.focus(); }
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!form.de.value || !form.ate.value) return toast('Informe as duas datas.', 'erro');
    if (form.ate.value < form.de.value) return toast('A data final é anterior à inicial.', 'erro');
    st.de = form.de.value; st.ate = form.ate.value; form.hidden = true; $('#r-pers', el).setAttribute('aria-expanded', false); carregar();
  });
  $('#r-limpar', el).addEventListener('click', () => { st.de = st.ate = null; form.hidden = true; carregar(); });
  $('#r-csv', el).addEventListener('click', () => {
    if (!linhas.length) return toast('Nada para exportar.', 'info');
    const p = periodo();
    baixar(`resultados-${st.agrupar}-${p.ini}-a-${p.fim}.csv`, paraCSV(linhas.map(l => ({
      periodo: st.agrupar === 'mes' ? mesCurto(l.periodo) : data(l.periodo), dia_semana: st.agrupar === 'dia' ? diaSemana(l.periodo) : '',
      vendas: +l.vendas_qtd, receita: +l.receita, descontos: +l.descontos, taxas: +l.taxas, cmv: +l.cmv, perdas: +l.perdas,
      margem_contribuicao: Math.round((+l.receita - +l.taxas - +l.cmv - +l.perdas) * 100) / 100, despesas: +l.despesas, lucro: +l.lucro,
      margem_pct: +l.receita ? Math.round(+l.lucro / +l.receita * 10000) / 100 : null
    }))), 'text/csv');
  });
  carregar();
}

