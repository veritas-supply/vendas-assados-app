/* Início: KPIs de hoje (painel_hoje), últimos 14 dias, vendido hoje por produto, encomendas de hoje, alertas e atalhos.
   A cópia de segurança fica em Configurações › Dados (não aparece aqui). */
import { $, esc, ico, brl, brlCurto, qtd, num, hora, dataCurta, diaSemana, kpi, vazio, carregando } from '../ui.js';
import { barras, sparkline } from '../graficos.js';
import { mensagemErro } from '../sb.js';
import { abrirCaixaFluxo, seloEncomenda, pixConfigurado } from '../operacao.js';

export const titulo = 'Início';

function saudacao() {
  const h = +new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }).format(new Date());
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export async function render(el, ctx) {
  el.innerHTML = carregando('Carregando o dia…');
  let p;
  try { p = await ctx.rpc('painel_hoje'); }
  catch (e) { el.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`; return; }

  const dias = p.ultimos_14_dias || [];
  const anteriores = dias.slice(0, -1).filter(d => +d.receita > 0);
  const media = anteriores.length ? anteriores.reduce((a, d) => a + +d.receita, 0) / anteriores.length : 0;
  const cfg = ctx.config || {};

  // alertas
  const alertas = [];
  if (!p.caixa_aberto) alertas.push({ tipo: 'alerta', icone: 'caixa', texto: '<b>Caixa fechado.</b> Abra o caixa para conferir o dinheiro no fim do dia.', acao: '<button class="btn peq sec" type="button" data-abrir-caixa>Abrir caixa</button>' });
  if (+p.pix_pendente_qtd > 0) alertas.push({ tipo: 'alerta', icone: 'pix', texto: `<b>${num(p.pix_pendente_qtd)} Pix a confirmar</b> (${brl(p.pix_pendente_valor)}). Confira no banco.`, acao: '<a class="btn peq sec" href="#/vendas?status=pendente">Ver vendas</a>' });
  if ((p.estoque_baixo || []).length) {
    const nomes = p.estoque_baixo.slice(0, 3).map(i => `${esc(i.nome)} (${esc(qtd(i.estoque_atual, i.unidade))})`).join(', ');
    alertas.push({ tipo: 'perigo', icone: 'pacote', texto: `<b>Insumos acabando:</b> ${nomes}${p.estoque_baixo.length > 3 ? ` e mais ${p.estoque_baixo.length - 3}` : ''}.`, acao: '<a class="btn peq sec" href="#/insumos?filtro=baixo">Ver insumos</a>' });
  }
  if (!pixConfigurado(cfg)) alertas.push({ tipo: 'info', icone: 'qr', texto: '<b>Pix sem chave cadastrada.</b> Cadastre para gerar o QR Code nas vendas.', acao: '<a class="btn peq sec" href="#/configuracoes?aba=pix">Configurar</a>' });

  const encs = p.encomendas_hoje || [];
  const prods = p.produtos_hoje || [];
  const dataHoje = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  el.innerHTML = `
    <div class="painel-cab">
      <div><h2>${saudacao()}${cfg.nome_negocio ? `, ${esc(cfg.nome_negocio)}` : ''}</h2><p class="pg-sub">${esc(dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1))}</p></div>
    </div>
    <div class="atalhos">
      <a class="atalho principal" href="#/vender"><span class="atalho-ic">${ico('carrinho', 'g')}</span><span><b>Vender</b><small>Abrir o caixa de vendas</small></span></a>
      <a class="atalho" href="#/compras/nova"><span class="atalho-ic">${ico('sacola', 'g')}</span><span><b>Nova compra</b><small>Entrada de insumos</small></span></a>
      ${p.caixa_aberto
        ? `<a class="atalho" href="#/caixa"><span class="atalho-ic">${ico('caixa', 'g')}</span><span><b>Caixa</b><small>Aberto · ver resumo</small></span></a>`
        : `<button class="atalho" type="button" data-abrir-caixa><span class="atalho-ic">${ico('caixa', 'g')}</span><span><b>Abrir caixa</b><small>Informar o troco inicial</small></span></button>`}
      <a class="atalho" href="#/encomendas"><span class="atalho-ic">${ico('agenda', 'g')}</span><span><b>Encomendas</b><small>${encs.length ? `${encs.length} para hoje` : 'Nenhuma para hoje'}</small></span></a>
    </div>
    ${alertas.length ? `<div class="alertas">${alertas.map(a => `<div class="aviso ${a.tipo}">${ico(a.icone)}<span class="cresce">${a.texto}</span>${a.acao}</div>`).join('')}</div>` : ''}
    <div class="kpis cinco">
      ${kpi({ rotulo: 'Vendido hoje', valor: brl(p.vendas_total), destaque: true, href: '#/vendas', spark: sparkline(dias.map(d => +d.receita), { cor: 'currentColor' }),
        sub: media ? `média ${brlCurto(media)}/dia` : 'últimos 14 dias' })}
      ${kpi({ rotulo: 'Vendas', valor: num(p.vendas_qtd), sub: 'hoje', href: '#/vendas' })}
      ${kpi({ rotulo: 'Ticket médio', valor: brl(p.ticket_medio), sub: 'por venda' })}
      ${kpi({ rotulo: 'Lucro bruto', valor: brl(p.lucro_bruto), sub: +p.vendas_total ? `${num(p.lucro_bruto / p.vendas_total * 100, 0)}% das vendas` : 'antes das despesas' })}
      ${kpi({ rotulo: 'Pix a confirmar', valor: brl(p.pix_pendente_valor), sub: +p.pix_pendente_qtd ? `${num(p.pix_pendente_qtd)} venda${+p.pix_pendente_qtd > 1 ? 's' : ''}` : 'tudo confirmado', href: '#/vendas?status=pendente' })}
    </div>
    <div class="grade">
      <section class="cartao c8">
        <div class="cartao-topo"><div><h2>Últimos 14 dias</h2><p class="sub">Vendas e lucro bruto por dia</p></div>
          <a class="link" href="#/resultados">Resultados ${ico('direita', 'p')}</a></div>
        <div id="g14"></div>
      </section>
      <section class="cartao c4">
        <div class="cartao-topo"><div><h2>Encomendas de hoje</h2><p class="sub">${encs.length ? `${encs.length} para retirar` : 'Nada agendado'}</p></div>
          <a class="link" href="#/encomendas?aba=hoje">Ver todas ${ico('direita', 'p')}</a></div>
        ${encs.length ? `<ul class="lista-enc">${encs.map(e => `<li><a href="#/encomendas?aba=hoje">
            <span class="lista-enc-hora">${hora(e.retirada_em)}</span>
            <span class="cresce corta"><b>${esc(e.cliente)}</b><small>${brl(e.total_previsto)}</small></span>${seloEncomenda(e.status)}</a></li>`).join('')}</ul>`
          : vazio('Nenhuma encomenda para retirar hoje.', { icone: 'agenda', acao: '<a class="btn sec peq" href="#/encomendas?nova=1">Nova encomenda</a>' })}
      </section>
      <section class="cartao c12 justo">
        <div class="cartao-topo"><div><h2>Vendido hoje por produto</h2><p class="sub">Quantidade e valor de cada produto vendido hoje</p></div>
          <a class="link" href="#/vendas">Vendas do dia ${ico('direita', 'p')}</a></div>
        <div id="t-prod"></div>
      </section>
    </div>`;

  // gráfico
  if (dias.length) {
    barras($('#g14', el), {
      categorias: dias.map(d => `${diaSemana(d.dia).replace('.', '')} ${dataCurta(d.dia)}`),
      series: [{ nome: 'Vendas', cor: 'var(--c-receita)', valores: dias.map(d => +d.receita) },
        { nome: 'Lucro bruto', cor: 'var(--c-lucro)', valores: dias.map(d => +d.lucro) }],
      altura: 240
    });
  } else $('#g14', el).innerHTML = vazio('Sem vendas nos últimos dias.', { icone: 'grafico' });

  // vendido hoje por produto
  const tp = $('#t-prod', el);
  if (!prods.length) tp.innerHTML = vazio('Nenhuma venda hoje ainda.', { icone: 'carrinho', acao: '<a class="btn sec peq" href="#/vender">Vender</a>' });
  else {
    const totalValor = prods.reduce((a, x) => a + +x.valor, 0) || 1;
    tp.innerHTML = `<div class="tabela-wrap"><table class="tab responsiva"><thead><tr><th>Produto</th><th class="dir">Quantidade</th><th class="dir">Valor</th><th class="so-computador">Parte do dia</th></tr></thead><tbody>
      ${prods.map(x => {
        const pv = +x.valor / totalValor * 100;
        return `<tr><td class="principal" data-rotulo="Produto">${esc(x.nome)}</td>
          <td class="dir" data-rotulo="Quantidade">${esc(qtd(x.vendido, x.unidade))}</td>
          <td class="dir forte" data-rotulo="Valor">${esc(brl(x.valor))}</td>
          <td class="so-computador" data-rotulo="Parte do dia"><span class="linha nowrap"><span class="barrinha cresce" title="${num(pv, 0)}% do valor vendido"><i style="width:${pv.toFixed(1)}%"></i></span><span class="mudo pequeno num">${num(pv, 0)}%</span></span></td></tr>`;
      }).join('')}</tbody><tfoot><tr><td data-rotulo="">Total</td><td></td><td class="dir" data-rotulo="Valor">${esc(brl(prods.reduce((a, x) => a + +x.valor, 0)))}</td><td class="so-computador"></td></tr></tfoot></table></div>`;
  }

  el.onclick = async e => {
    const b = e.target.closest('[data-abrir-caixa]');
    if (b && await abrirCaixaFluxo(ctx)) render(el, ctx);
  };
}
