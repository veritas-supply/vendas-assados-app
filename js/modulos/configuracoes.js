/* Configurações: negócio, Pix, precificação, formas de pagamento, categorias, dados (exportar) e conta. */
import { $, $$, h, esc, ico, selo, brl, pct, num, dataHora, toast, confirmar, formulario, tabela, abas, vazio, carregando,
  camposHTML, lerCampos, ligarCampos, ocupado, baixar, paraCSV, hojeISO, debounce } from '../ui.js';
import { brcode, qrSvg } from '../pix.js';
import { DOMINIO_USUARIO } from '../config.js';

export const titulo = 'Configurações';

const ABAS = [
  { id: 'negocio', rotulo: 'Negócio', icone: 'loja' },
  { id: 'pix', rotulo: 'Pix', icone: 'pix' },
  { id: 'precificacao', rotulo: 'Precificação', icone: 'porcento' },
  { id: 'formas', rotulo: 'Formas de pagamento', icone: 'cartao' },
  { id: 'categorias', rotulo: 'Categorias', icone: 'camadas' },
  { id: 'dados', rotulo: 'Dados', icone: 'banco' },
  { id: 'conta', rotulo: 'Conta', icone: 'usuario' }
];

// Tabelas exportadas (ordem do contrato §2)
const TABELAS = ['configuracoes', 'categorias', 'fornecedores', 'insumos', 'precos_fornecedor', 'produtos', 'ficha_tecnica',
  'compras', 'itens_compra', 'producoes', 'movimentos_estoque', 'formas_pagamento', 'caixas', 'movimentos_caixa',
  'encomendas', 'itens_encomenda', 'vendas', 'itens_venda', 'pagamentos', 'despesas'];

// Planilhas oferecidas uma a uma (nome amigável e o que tem dentro)
const PLANILHAS = {
  vendas: ['Vendas', 'Uma linha por venda: total, desconto, custo e situação'],
  itens_venda: ['Itens vendidos', 'Os produtos de cada venda'],
  pagamentos: ['Pagamentos', 'Como cada venda foi paga'],
  despesas: ['Despesas', 'Fixas e variáveis'],
  compras: ['Compras', 'Uma linha por compra'],
  itens_compra: ['Itens comprados', 'Os insumos de cada compra'],
  insumos: ['Insumos', 'Saldo e custo médio'],
  movimentos_estoque: ['Entradas e saídas dos insumos', 'Compras, vendas, perdas e correções'],
  produtos: ['Produtos', 'Cadastro e preços'],
  ficha_tecnica: ['Fichas técnicas', 'O que vai em cada produto'],
  fornecedores: ['Fornecedores', 'Contatos'],
  precos_fornecedor: ['Preços dos fornecedores', 'Último preço de cada insumo'],
  encomendas: ['Encomendas', 'Clientes, retirada e sinal'],
  itens_encomenda: ['Itens das encomendas', 'Os produtos de cada encomenda'],
  caixas: ['Caixas', 'Aberturas e fechamentos'],
  movimentos_caixa: ['Sangrias e suprimentos', 'Retiradas e reforços do caixa']
};

const TIPOS_FORMA = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['cartao', 'Cartão'], ['outro', 'Outro']];
const TIPOS_CATEGORIA = [['produto', 'De produto'], ['insumo', 'De insumo'], ['despesa', 'De despesa']];

export async function render(el, ctx) {
  el.innerHTML = `<div class="pg-cab"><p class="pg-sub">Ajuste o sistema ao jeito do seu negócio. Tudo aqui pode ser mudado depois.</p></div>
    <div id="cfg-abas"></div><div id="cfg-conteudo"></div>`;
  const conteudo = $('#cfg-conteudo', el);
  const telas = { negocio, pix, precificacao, formas, categorias, dados, conta };
  abas($('#cfg-abas', el), ABAS, id => {
    history.replaceState(null, '', `#/configuracoes?aba=${id}`);
    conteudo.innerHTML = '';
    const area = h('div', { class: 'entra', role: 'tabpanel', 'aria-labelledby': `aba-${id}` });
    conteudo.append(area);
    Promise.resolve(telas[id](area, ctx)).catch(e => { area.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(e.message)}</span></div>`; });
  }, { inicial: ctx.query.get('aba') || 'negocio' });
}

// ------------------------------------------------------------------ salvar configuracoes
async function salvarConfig(ctx, valores) {
  await ctx.q('configuracoes').update(valores).eq('owner', ctx.usuario.id);
  await ctx.recarregarConfig();
}

/* Cartão com formulário de configuração: campos + botão Salvar. */
function cartaoForm(area, ctx, { tituloCartao, sub, campos, depois, extra = '' }) {
  const id = 'cf-' + Math.random().toString(36).slice(2, 7);
  const cartao = h('section', { class: 'cartao' });
  cartao.innerHTML = `<div class="cartao-topo"><div><h2>${esc(tituloCartao)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div></div>
    <form class="form-grade" id="${id}" novalidate>${camposHTML(campos, ctx.config, id)}</form>${extra}
    <div class="form-acoes"><button class="btn" type="submit" form="${id}">${ico('ok', 'p')}Salvar</button></div>`;
  area.append(cartao);
  const form = $('form', cartao);
  ligarCampos(form, campos);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const { valores, erros } = lerCampos(form, campos);
    const msgs = Object.entries(erros);
    if (msgs.length) {
      const [nome, msg] = msgs[0];
      toast(`${campos.find(c => c.nome === nome)?.rotulo}: ${msg}`, 'erro');
      form.querySelector(`[name="${nome}"]`)?.focus();
      return;
    }
    try {
      await ocupado($('.form-acoes .btn', cartao), () => salvarConfig(ctx, valores));
      toast('Configurações salvas.');
      depois?.();
    } catch (err) { toast(err.message, 'erro'); }
  });
  return { cartao, form };
}

// ------------------------------------------------------------------ Negócio
function negocio(area, ctx) {
  cartaoForm(area, ctx, {
    tituloCartao: 'Dados do negócio',
    sub: 'O nome aparece no menu, na tela de entrada e nos arquivos exportados.',
    campos: [{ nome: 'nome_negocio', rotulo: 'Nome do negócio', obrigatorio: true, maxlength: 60, largura: 'inteira', placeholder: 'Ex.: Assados do Zé' }]
  });
}

// ------------------------------------------------------------------ Pix
function pix(area, ctx) {
  area.innerHTML = '<div class="grade"><div class="c7" id="pix-form"></div><div class="c5" id="pix-previa"></div></div>';
  const campos = [
    { nome: 'pix_chave', rotulo: 'Chave Pix', largura: 'inteira', placeholder: 'E-mail, CPF/CNPJ, +55DDDNÚMERO ou chave aleatória',
      ajuda: 'Telefone no formato +5511999998888. CPF e CNPJ podem ir com ou sem pontuação.' },
    { nome: 'pix_nome', rotulo: 'Nome do recebedor', maxlength: 25, ajuda: 'Até 25 letras, como aparece no banco.' },
    { nome: 'pix_cidade', rotulo: 'Cidade', maxlength: 15, ajuda: 'Até 15 letras.' }
  ];
  const { form } = cartaoForm($('#pix-form', area), ctx, {
    tituloCartao: 'Recebimento por Pix',
    sub: 'O app gera o QR Code com o valor de cada venda. Não há integração com o banco: confira o recebimento no aplicativo do banco e toque em "Recebido".',
    campos
  });
  const previa = h('section', { class: 'cartao' });
  previa.innerHTML = `<div class="cartao-topo"><div><h2>QR de teste</h2><p class="sub">Pague R$ 0,01 com o celular para conferir se a chave está certa.</p></div></div><div id="pix-qr"></div>`;
  $('#pix-previa', area).append(previa);
  const desenhar = () => {
    const { valores: v } = lerCampos(form, campos);
    const alvo = $('#pix-qr', previa);
    if (!v.pix_chave) { alvo.innerHTML = vazio('Preencha a chave para ver o QR Code.', { icone: 'qr' }); return; }
    try {
      const codigo = brcode({ chave: v.pix_chave, nome: v.pix_nome, cidade: v.pix_cidade, valor: 0.01, txid: 'TESTE' });
      alvo.innerHTML = `<div class="pix-caixa"><div class="pix-qr">${qrSvg(codigo)}</div><div class="pix-valor">${brl(0.01)}</div>
        <div class="pix-copia" id="pix-codigo">${esc(codigo)}</div>
        <button class="btn sec bloco" type="button" id="pix-copiar">${ico('copiar', 'p')}Copiar código</button></div>`;
      $('#pix-copiar', alvo).addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(codigo); toast('Código Pix copiado.'); } catch { toast('Não foi possível copiar. Selecione o texto.', 'erro'); }
      });
    } catch (e) { alvo.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(e.message)}</span></div>`; }
  };
  form.addEventListener('input', debounce(desenhar, 250));
  desenhar();
}

// ------------------------------------------------------------------ Precificação
function precificacao(area, ctx) {
  area.innerHTML = '<div class="grade"><div class="c7" id="pr-form"></div><div class="c5" id="pr-expl"></div></div>';
  const campos = [
    { nome: 'impostos_pct', rotulo: 'Impostos', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 100, ajuda: 'Sobre a venda (ex.: Simples Nacional). MEI com DAS fixo: deixe 0 e lance o DAS em Despesas.' },
    { nome: 'despesas_fixas_pct', rotulo: 'Despesas fixas', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 100, ajuda: 'Quanto as fixas do mês representam do faturamento.' },
    { nome: 'taxa_media_pct', rotulo: 'Taxa média de pagamento', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 100, ajuda: 'Média das taxas da maquininha considerando o Pix (0%).' },
    { nome: 'margem_padrao_pct', rotulo: 'Margem de lucro padrão', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 100, ajuda: 'Pode ser trocada em cada produto.' },
    { nome: 'arredondamento', rotulo: 'Arredondar o preço sugerido', tipo: 'select', largura: 'inteira', obrigatorio: true,
      opcoes: [[0, 'Não arredondar'], [0.5, 'Para ,50 acima'], [0.9, 'Para ,90 acima (ex.: 46,83 → 46,90)'], [0.99, 'Para ,99 acima (ex.: 46,83 → 46,99)']],
      ajuda: 'Vale para o preço automático dos produtos. O preço sobe até o próximo final escolhido; nunca desce.' }
  ];
  if (![0, 0.5, 0.9, 0.99].includes(+ctx.config.arredondamento)) campos[4].opcoes.push([+ctx.config.arredondamento, `Para ,${String(Math.round(+ctx.config.arredondamento * 100)).padStart(2, '0')} acima`]);
  const { form } = cartaoForm($('#pr-form', area), ctx, {
    tituloCartao: 'Precificação',
    sub: 'Base do preço automático de cada produto (Produtos e preços). Mudou aqui, os preços automáticos acompanham.',
    campos: campos.map(c => (c.tipo === 'select' ? { ...c, padrao: 0.9 } : c)),
    depois: () => explicar()
  });
  const expl = h('section', { class: 'cartao' });
  $('#pr-expl', area).append(expl);
  const explicar = () => {
    const { valores: v } = lerCampos(form, campos);
    const soma = (+v.impostos_pct || 0) + (+v.despesas_fixas_pct || 0) + (+v.taxa_media_pct || 0) + (+v.margem_padrao_pct || 0);
    const divisor = 1 - soma / 100;
    const custo = 29.5;
    let preco = divisor > 0 ? custo / divisor : null;
    const arr = +v.arredondamento || 0;
    if (preco !== null && arr > 0) { const b = Math.floor(preco); preco = b + arr >= preco - 1e-9 ? b + arr : b + 1 + arr; }
    expl.innerHTML = `<div class="cartao-topo"><div><h2>Como o preço é calculado</h2><p class="sub">O preço cobre o custo da ficha técnica, as despesas, os impostos e as taxas, e ainda deixa a margem.</p></div></div>
      <div class="aviso info mb-2"><span><b>Preço = custo ÷ (1 − (fixas + impostos + taxa + margem) ÷ 100)</b></span></div>
      <dl class="lista-def">
        <dt>Soma dos percentuais</dt><dd>${pct(soma, 2)}</dd>
        <dt>Divisor</dt><dd>${divisor > 0 ? num(divisor, 4) : '—'}</dd>
        <dt>Exemplo: custo de um frango</dt><dd>${brl(custo)}</dd>
        <dt>Preço automático</dt><dd class="marca-t">${preco !== null ? brl(preco) : '—'}</dd>
        <dt>Markup equivalente sobre o custo</dt><dd>${preco !== null ? num(preco / custo, 2).replace(/$/, '×') : '—'}</dd>
        <dt>Lucro por unidade</dt><dd class="ok-t">${preco !== null ? brl(preco * (+v.margem_padrao_pct || 0) / 100) : '—'}</dd>
      </dl>
      ${divisor <= 0 ? `<div class="aviso perigo mt-2">${ico('alerta')}<span>A soma passou de 100%: não existe preço que cubra tudo. Reduza algum percentual.</span></div>`
        : `<p class="nota mt-2">Margem de ${pct(v.margem_padrao_pct || 0, 0)} é sobre o <b>preço</b>, não sobre o custo. Por isso o markup (${num(preco / custo, 2)}×) é maior que 1 + margem.</p>`}`;
  };
  form.addEventListener('input', debounce(explicar, 150));
  form.addEventListener('change', explicar);
  explicar();
}

// ------------------------------------------------------------------ CRUD genérico em tabela
function crud(area, ctx, { tabelaNome, tituloCartao, sub, novoTexto, campos, colunas, filtro = q => q, ordem = [['ordem'], ['nome']], extra = {}, vazioMsg, antesDoTopo = '' }) {
  const cartao = h('section', { class: 'cartao justo' });
  cartao.innerHTML = `<div class="cartao-topo"><div><h2>${esc(tituloCartao)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div>
    <div class="cartao-acoes"><button class="btn peq" type="button" data-novo>${ico('mais', 'p')}${esc(novoTexto)}</button></div></div>${antesDoTopo}<div class="lista"></div>`;
  area.append(cartao);
  const lista = $('.lista', cartao);
  let linhas = [];
  const carregar = async () => {
    lista.innerHTML = carregando();
    try {
      let b = filtro(ctx.q(tabelaNome).select('*'));
      for (const [c, o] of ordem) b = b.order(c, o || {});
      linhas = await b;
      desenhar();
    } catch (e) { lista.innerHTML = `<div class="aviso perigo" style="margin:16px 24px">${ico('alerta')}<span>${esc(e.message)}</span></div>`; }
  };
  const editar = async linha => {
    const r = await formulario(campos(), linha || { ativo: true, ordem: (linhas.at(-1)?.ordem ?? 0) + 1, ...extra }, {
      titulo: linha ? 'Editar' : novoTexto,
      aoSalvar: async v => {
        if (linha) await ctx.q(tabelaNome).update(v).eq('id', linha.id);
        else await ctx.q(tabelaNome).insert({ ...extra, ...v });
      }
    });
    if (r) { toast(linha ? 'Alterações salvas.' : 'Cadastrado.'); carregar(); }
  };
  const excluir = async linha => {
    if (!await confirmar(`Excluir "${linha.nome}"? Se já foi usado em algum registro, o melhor é desativar.`, { titulo: 'Excluir', perigo: true, sim: 'Excluir' })) return;
    try { await ctx.q(tabelaNome).delete().eq('id', linha.id); toast('Excluído.'); carregar(); }
    catch (e) { toast(e.message, 'erro'); }
  };
  const desenhar = () => {
    const cols = [...colunas, {
      titulo: '', alinhar: 'dir', classe: 'acoes', render: () => h('div', { class: 'acoes-linha' },
        h('button', { class: 'btn fantasma btn-ic peq', type: 'button', 'aria-label': 'Editar', title: 'Editar', html: ico('editar', 'p'), 'data-ed': '' }),
        h('button', { class: 'btn fantasma perigo btn-ic peq', type: 'button', 'aria-label': 'Excluir', title: 'Excluir', html: ico('lixo', 'p'), 'data-ex': '' }))
    }];
    const t = tabela(cols, linhas, { aoClicar: l => editar(l), vazio: vazioMsg });
    $$('tbody tr', t).forEach((tr, i) => {
      $('[data-ed]', tr)?.addEventListener('click', () => editar(linhas[i]));
      $('[data-ex]', tr)?.addEventListener('click', () => excluir(linhas[i]));
    });
    lista.replaceChildren(t);
  };
  $('[data-novo]', cartao).addEventListener('click', () => editar(null));
  carregar();
  return { carregar, cartao };
}

const seloAtivo = l => (l.ativo ? selo('Ativo', 'ok') : selo('Inativo', ''));

// ------------------------------------------------------------------ Formas de pagamento
function formas(area, ctx) {
  crud(area, ctx, {
    tabelaNome: 'formas_pagamento',
    tituloCartao: 'Formas de pagamento',
    sub: 'Só registram como o cliente pagou. A taxa é descontada no resultado (ex.: crédito 4,99%).',
    novoTexto: 'Nova forma',
    vazioMsg: 'Nenhuma forma de pagamento cadastrada.',
    campos: () => [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 40, placeholder: 'Ex.: Crédito' },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', obrigatorio: true, opcoes: TIPOS_FORMA, ajuda: 'Pix gera QR Code; Dinheiro calcula o troco.' },
      { nome: 'taxa_pct', rotulo: 'Taxa', tipo: 'number', sufixo: '%', casas: 2, min: 0, max: 100, padrao: 0 },
      { nome: 'ordem', rotulo: 'Posição no pagamento', tipo: 'number', casas: 0, min: 0, ajuda: 'As formas aparecem da menor para a maior posição.' },
      { nome: 'ativo', rotulo: 'Ativa (aparece na venda)', tipo: 'checkbox', largura: 'inteira' }
    ],
    colunas: [
      { titulo: 'Nome', campo: 'nome', principal: true, classe: 'forte' },
      { titulo: 'Tipo', render: l => selo(TIPOS_FORMA.find(t => t[0] === l.tipo)?.[1] || l.tipo, l.tipo === 'pix' ? 'marca' : 'info') },
      { titulo: 'Taxa', alinhar: 'dir', render: l => esc(pct(l.taxa_pct || 0, 2)) },
      { titulo: 'Posição', campo: 'ordem', alinhar: 'dir' },
      { titulo: 'Situação', render: seloAtivo }
    ]
  });
}

// ------------------------------------------------------------------ Categorias
function categorias(area, ctx) {
  let tipo = ctx.query.get('tipo') || 'produto';
  const filtroHTML = `<div class="linha filtro-cartao"><div class="seg" role="group" aria-label="Tipo de categoria">
    ${TIPOS_CATEGORIA.map(([v, r]) => `<button type="button" data-tipo="${v}" aria-pressed="${v === tipo}">${esc(r)}</button>`).join('')}</div></div>`;
  let lista;
  const montar = () => {
    area.innerHTML = '';
    lista = crud(area, ctx, {
      tabelaNome: 'categorias',
      tituloCartao: 'Categorias',
      sub: 'Organizam os produtos na tela de venda, os insumos e as despesas.',
      novoTexto: 'Nova categoria',
      vazioMsg: 'Nenhuma categoria deste tipo.',
      filtro: q => q.eq('tipo', tipo),
      extra: { tipo },
      antesDoTopo: filtroHTML,
      campos: () => [
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, maxlength: 40, largura: 'inteira', placeholder: tipo === 'produto' ? 'Ex.: Acompanhamentos' : tipo === 'insumo' ? 'Ex.: Temperos' : 'Ex.: Energia' },
        { nome: 'ordem', rotulo: 'Posição na lista', tipo: 'number', casas: 0, min: 0, ajuda: tipo === 'produto' ? 'Na tela de venda, as categorias aparecem da menor para a maior posição.' : 'As categorias aparecem da menor para a maior posição.' },
        { nome: 'ativo', rotulo: 'Ativa', tipo: 'checkbox' }
      ],
      colunas: [
        { titulo: 'Nome', campo: 'nome', principal: true, classe: 'forte' },
        { titulo: 'Posição', campo: 'ordem', alinhar: 'dir' },
        { titulo: 'Situação', render: seloAtivo }
      ]
    });
    $$('[data-tipo]', lista.cartao).forEach(b => b.addEventListener('click', () => {
      tipo = b.dataset.tipo;
      history.replaceState(null, '', `#/configuracoes?aba=categorias&tipo=${tipo}`);
      montar();
    }));
  };
  montar();
}

// ------------------------------------------------------------------ Dados (exportar)
async function lerTudo(ctx, t) {
  const passo = 1000; let de = 0; const out = [];
  for (;;) {
    const parte = await ctx.q(t).select('*').range(de, de + passo - 1);
    out.push(...parte);
    if (parte.length < passo) return out;
    de += passo;
  }
}
const nomeArquivo = (ctx, sufixo) => `${(ctx.config.nome_negocio || 'assados').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${sufixo}`;

function dados(area, ctx) {
  const ultimo = ctx.config.ultimo_backup_em;
  const dias = ultimo ? Math.floor((Date.now() - new Date(ultimo)) / 864e5) : null;
  const aviso = !ultimo ? `<div class="aviso alerta mb-2">${ico('alerta')}<span>Nenhuma cópia feita ainda. O plano gratuito do Supabase não guarda cópias que dê para restaurar: baixe uma de vez em quando (o ideal é toda semana).</span></div>`
    : dias > 7 ? `<div class="aviso alerta mb-2">${ico('alerta')}<span>Última cópia em <b>${esc(dataHora(ultimo))}</b>, há ${dias} dias. Vale baixar uma nova.</span></div>`
    : `<div class="aviso ok mb-2">${ico('okCirculo')}<span>Última cópia em <b>${esc(dataHora(ultimo))}</b>.</span></div>`;
  area.innerHTML = `<div class="grade">
    <section class="cartao c5"><div class="cartao-topo"><div><h2>Cópia de segurança</h2><p class="sub">Um arquivo com todos os seus dados. Guarde no Google Drive ou no computador.</p></div></div>
      ${aviso}<button class="btn" type="button" id="bt-json">${ico('baixar', 'p')}Baixar cópia de segurança</button></section>
    <section class="cartao c7 justo"><div class="cartao-topo"><div><h2>Planilhas (CSV)</h2><p class="sub">Uma de cada vez, para abrir no Excel ou no Google Planilhas.</p></div></div>
      <div id="lista-csv"></div></section></div>`;
  $('#bt-json', area).addEventListener('click', e => ocupado(e.currentTarget, async () => {
    try {
      const saida = { app: 'vendas-assados', exportado_em: new Date().toISOString(), tabelas: {} };
      for (const t of TABELAS) saida.tabelas[t] = await lerTudo(ctx, t);
      baixar(nomeArquivo(ctx, `backup-${hojeISO()}.json`), JSON.stringify(saida, null, 2), 'application/json');
      await salvarConfig(ctx, { ultimo_backup_em: new Date().toISOString() });
      toast('Cópia de segurança baixada.');
      dados(area, ctx);
    } catch (err) { toast(err.message, 'erro'); }
  }));
  const linhas = Object.entries(PLANILHAS).map(([t, r]) => ({ t, r }));
  const t = tabela([
    { titulo: 'Dados', principal: true, render: l => `<span class="forte">${esc(l.r[0])}</span><small>${esc(l.r[1])}</small>` },
    { titulo: '', alinhar: 'dir', classe: 'acoes', render: l => `<button class="btn sec peq" type="button" data-csv="${l.t}">${ico('baixar', 'p')}CSV</button>` }
  ], linhas);
  $('#lista-csv', area).append(t);
  $$('[data-csv]', area).forEach(b => b.addEventListener('click', () => ocupado(b, async () => {
    try {
      const nome = b.dataset.csv;
      const rows = await lerTudo(ctx, nome);
      if (!rows.length) return toast(`Nada para exportar em "${PLANILHAS[nome][0]}".`, 'info');
      baixar(nomeArquivo(ctx, `${nome}-${hojeISO()}.csv`), paraCSV(rows), 'text/csv');
    } catch (err) { toast(err.message, 'erro'); }
  })));
}

// ------------------------------------------------------------------ Conta
function conta(area, ctx) {
  const desenhar = () => {
    const t = ctx.tema();
    area.innerHTML = `<div class="grade">
      <section class="cartao c6"><div class="cartao-topo"><div><h2>Aparência</h2><p class="sub">O tema fica salvo neste aparelho.</p></div></div>
        <div class="seg" role="group" aria-label="Tema">
          <button type="button" data-tema="claro" aria-pressed="${t === 'claro'}">${ico('sol', 'p')} Claro</button>
          <button type="button" data-tema="escuro" aria-pressed="${t === 'escuro'}">${ico('lua', 'p')} Escuro</button>
        </div></section>
      <section class="cartao c6"><div class="cartao-topo"><div><h2>Sessão</h2><p class="sub">Conectado como <b>${esc((ctx.usuario?.email || '').replace('@' + DOMINIO_USUARIO, ''))}</b>.</p></div></div>
        ${ctx.demo ? `<div class="aviso info mb-2">${ico('info')}<span>Modo demonstração: os dados ficam só neste navegador.</span></div>` : ''}
        <div class="grupo-btn"><button class="btn sec" type="button" id="bt-sair">${ico('sair', 'p')}Sair</button>
        ${ctx.demo ? '<button class="btn fantasma" type="button" id="bt-sair-demo">Desligar o modo demonstração</button>' : ''}</div></section></div>`;
    $$('[data-tema]', area).forEach(b => {
      b.addEventListener('click', () => { if (ctx.tema() !== b.dataset.tema) ctx.alternarTema(); desenhar(); });
    });
    $('#bt-sair', area).addEventListener('click', async () => { if (await confirmar('Sair deste aparelho?', { sim: 'Sair' })) ctx.sair(); });
    $('#bt-sair-demo', area)?.addEventListener('click', () => { location.href = location.pathname + '?demo=0'; });
  };
  desenhar();
}
