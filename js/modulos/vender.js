/* Vender (PDV): grade de produtos, carrinho, desconto, pagamento (dividido, troco, Pix) e registrar_venda.
   Celular primeiro: barra de total fixa embaixo e carrinho como folha. O carrinho fica em localStorage.
   #/vender?encomenda=<id> carrega a encomenda (itens + sinal como pagamento antecipado). */
import { $, $$, h, esc, ico, brl, qtd, num, paraNumero, toast, modal, confirmar, formulario, vazio, carregando, ocupado } from '../ui.js';
import { mensagemErro } from '../sb.js';
import { teclado, mostrarPix, pixConfigurado, abrirCaixaFluxo, formasAtivas, ICONE_FORMA, novoTxid } from '../operacao.js';

export const titulo = 'Vender';

const CHAVE_CARRINHO = 'va_carrinho';
const CHAVE_ULTIMA = 'va_ultima_venda';
const r2 = n => Math.round((+n || 0) * 100) / 100;
const r3 = n => Math.round((+n || 0) * 1000) / 1000;
const precoP = p => +(p.preco_atual ?? p.preco_venda) || 0; // preço que vale (automático ou fixado)
const vazioCarrinho = () => ({ itens: [], desconto: { tipo: 'rs', valor: 0 }, cliente: '', observacao: '', encomenda_id: null, encomenda_cliente: '', antecipados: [] });

function lerCarrinho() {
  try { return { ...vazioCarrinho(), ...JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '{}') }; } catch { return vazioCarrinho(); }
}

export async function render(el, ctx) {
  let produtos = [], formas = [], categorias = [], caixa = undefined;
  let cat = localStorage.getItem('va_pdv_cat') || 'todas';
  let busca = '';
  let car = lerCarrinho();
  const montados = new Set(); // containers de carrinho visíveis (lateral e folha)

  el.innerHTML = `<div class="pdv">
    <section class="pdv-produtos">
      <div id="pdv-avisos"></div>
      <div class="pdv-topo">
        <div class="busca-campo pdv-busca"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input class="entrada" type="search" id="pdv-busca" placeholder="Buscar produto" aria-label="Buscar produto" autocomplete="off"><kbd class="so-computador">/</kbd></div>
        <div class="pdv-cats chips" id="pdv-cats" role="group" aria-label="Categorias"></div>
      </div>
      <div class="pdv-grade" id="pdv-grade">${carregando('Carregando produtos…')}</div>
    </section>
    <aside class="pdv-carrinho cartao" id="pdv-lateral" aria-label="Carrinho"></aside>
    <div class="pdv-barra" id="pdv-barra"></div>
  </div>`;
  const grade = $('#pdv-grade', el), cats = $('#pdv-cats', el), avisos = $('#pdv-avisos', el);

  // ---------------------------------------------------------------- dados
  async function carregar() {
    try {
      const [ps, fs] = await Promise.all([
        ctx.q('v_produtos').select('*').eq('ativo', true).order('categoria_ordem').order('nome'),
        formasAtivas(ctx)
      ]);
      produtos = ps; formas = fs;
      const vistos = new Map();
      for (const p of produtos) if (p.categoria_id && !vistos.has(p.categoria_id)) vistos.set(p.categoria_id, p.categoria_nome || 'Outros');
      categorias = [...vistos].map(([id, nome]) => ({ id: String(id), nome }));
      if (cat !== 'todas' && !categorias.some(c => c.id === cat)) cat = 'todas';
      // preços/nomes atualizados nos itens do carrinho (sem mudar preço de item editado à mão)
      desenharCats(); desenharGrade(); desenharCarrinhos();
    } catch (e) {
      grade.innerHTML = `<div class="aviso perigo">${ico('alerta')}<span>${esc(mensagemErro(e))}</span></div>`;
    }
  }
  async function verCaixa() {
    try { caixa = await ctx.rpc('resumo_caixa', {}); } catch { caixa = undefined; }
    desenharAvisos();
  }

  // ---------------------------------------------------------------- avisos (caixa / encomenda / pix)
  function desenharAvisos() {
    const partes = [];
    if (caixa === null) partes.push(`<div class="aviso alerta pdv-aviso">${ico('caixa')}<span class="cresce">Caixa fechado. As vendas são gravadas mesmo assim, mas ficam fora do fechamento.</span>
      <button class="btn peq sec" type="button" data-abrir-caixa>Abrir caixa</button></div>`);
    if (car.encomenda_id) partes.push(`<div class="aviso info pdv-aviso">${ico('agenda')}<span class="cresce">Entregando a encomenda nº ${esc(car.encomenda_id)}${car.encomenda_cliente ? ` de <b>${esc(car.encomenda_cliente)}</b>` : ''}.</span>
      <button class="btn peq fantasma" type="button" data-soltar-enc>Desvincular</button></div>`);
    avisos.innerHTML = partes.join('');
    $('[data-abrir-caixa]', avisos)?.addEventListener('click', async () => { if (await abrirCaixaFluxo(ctx)) verCaixa(); });
    $('[data-soltar-enc]', avisos)?.addEventListener('click', () => {
      car.encomenda_id = null; car.encomenda_cliente = ''; car.antecipados = []; salvar(); desenharAvisos(); desenharCarrinhos();
    });
  }

  // ---------------------------------------------------------------- grade
  function desenharCats() {
    if (categorias.length < 2) { cats.innerHTML = ''; return; }
    cats.innerHTML = [{ id: 'todas', nome: 'Todos' }, ...categorias].map(c =>
      `<button type="button" class="chip" data-cat="${esc(c.id)}" aria-pressed="${c.id === cat}">${esc(c.nome)}</button>`).join('');
  }
  cats.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    cat = b.dataset.cat; localStorage.setItem('va_pdv_cat', cat);
    $$('[data-cat]', cats).forEach(x => x.setAttribute('aria-pressed', x.dataset.cat === cat));
    desenharGrade();
  });
  const campoBusca = $('#pdv-busca', el);
  campoBusca.addEventListener('input', () => { busca = campoBusca.value.trim().toLowerCase(); desenharGrade(); });
  campoBusca.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      const primeiro = $('.pdv-prod', grade);
      if (primeiro) { primeiro.click(); campoBusca.select(); }
    } else if (e.key === 'Escape' && campoBusca.value) { e.stopPropagation(); campoBusca.value = ''; busca = ''; desenharGrade(); }
  });

  const noCarrinho = id => car.itens.filter(i => i.produto_id === id).reduce((a, i) => a + i.quantidade, 0);
  function desenharGrade() {
    const lista = produtos.filter(p => (cat === 'todas' || String(p.categoria_id) === cat) && (!busca || p.nome.toLowerCase().includes(busca)));
    if (!produtos.length) {
      grade.innerHTML = vazio('Cadastre os produtos em Produtos e preços para começar a vender.', { titulo: 'Nenhum produto ativo', icone: 'etiqueta', acao: '<a class="btn sec" href="#/produtos">Cadastrar produtos</a>' });
      return;
    }
    if (!lista.length) { grade.innerHTML = vazio('Nenhum produto encontrado.', { icone: 'busca' }); return; }
    grade.innerHTML = lista.map(p => {
      const n = noCarrinho(p.id);
      return `<button type="button" class="pdv-prod" data-id="${p.id}" style="--cor:${esc(p.cor || 'var(--marca)')}" aria-label="${esc(p.nome)}, ${precoP(p) > 0 ? `${esc(brl(precoP(p)))} por ${p.unidade_venda === 'kg' ? 'quilo' : 'unidade'}` : 'sem preço'}">
        <span class="pdv-prod-nome">${esc(p.nome)}</span>
        ${precoP(p) > 0 ? `<span class="pdv-prod-preco">${brl(precoP(p))} <small>/${p.unidade_venda}</small></span>` : '<span class="pdv-prod-preco sem-preco">Sem preço</span>'}
        ${p.unidade_venda === 'kg' ? '<span class="pdv-prod-kg">KG</span>' : ''}
        ${n > 0 ? `<span class="pdv-prod-qtd">${p.unidade_venda === 'kg' ? num(n, 3).replace(/0+$/, '').replace(/,$/, '') : num(n, 0)}</span>` : ''}
      </button>`;
    }).join('');
  }

  // toque curto / toque longo
  let timerLongo = null, longo = false;
  grade.addEventListener('pointerdown', e => {
    const b = e.target.closest('.pdv-prod'); if (!b) return;
    longo = false;
    clearTimeout(timerLongo);
    timerLongo = setTimeout(() => { longo = true; navigator.vibrate?.(15); ajustarProduto(+b.dataset.id); }, 520);
  });
  const cancelarLongo = () => clearTimeout(timerLongo);
  grade.addEventListener('pointerup', cancelarLongo);
  grade.addEventListener('pointerleave', cancelarLongo);
  grade.addEventListener('pointercancel', cancelarLongo);
  grade.addEventListener('contextmenu', e => { if (e.target.closest('.pdv-prod')) e.preventDefault(); });
  grade.addEventListener('click', e => {
    const b = e.target.closest('.pdv-prod'); if (!b) return;
    if (longo) { longo = false; return; }
    const p = produtos.find(x => x.id === +b.dataset.id); if (!p) return;
    b.classList.remove('tocou'); void b.offsetWidth; b.classList.add('tocou');
    tocar(p);
  });

  // ---------------------------------------------------------------- carrinho: operações
  function salvar() { localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(car)); }
  function mudou() { salvar(); desenharGrade(); desenharCarrinhos(); }
  // produto sem preço (sem ficha técnica e sem preço fixado): pergunta o preço desta venda
  async function pedirPreco(p) {
    return teclado({ titulo: `Preço de ${p.nome}`, sub: `Este produto ainda não tem preço. Informe o preço por ${p.unidade_venda === 'kg' ? 'quilo' : 'unidade'} nesta venda (para fixar, vá em Produtos e preços).`, modo: 'brl', confirmarTexto: 'Continuar' });
  }
  async function tocar(p) {
    let preco = precoP(p);
    if (!(preco > 0)) { preco = await pedirPreco(p); if (preco === null) return; }
    if (p.unidade_venda === 'kg') pesar(p, null, preco);
    else adicionar(p, 1, { preco });
  }
  function adicionar(p, quantidade, { somar = true, preco = precoP(p) } = {}) {
    const it = car.itens.find(i => i.produto_id === p.id && i.unidade === 'un' && somar && Math.abs(i.preco_unitario - preco) < 0.005);
    if (it) it.quantidade = r3(it.quantidade + quantidade);
    else car.itens.push({ chave: Date.now() + Math.random(), produto_id: p.id, nome: p.nome, unidade: p.unidade_venda, preco_unitario: r2(preco), quantidade: r3(quantidade) });
    mudou();
  }
  async function pesar(p, item, preco = precoP(p)) {
    const v = await teclado({ titulo: p.nome || item.nome, sub: 'Digite o peso na balança ou o valor em reais.', modo: 'kg', preco: item ? item.preco_unitario : preco, inicial: item?.quantidade, confirmarTexto: item ? 'Atualizar' : 'Adicionar' });
    if (v === null) return;
    if (item) { item.quantidade = r3(v); mudou(); }
    else adicionar(p, v, { somar: false, preco });
  }
  async function ajustarProduto(id) {
    const p = produtos.find(x => x.id === id); if (!p) return;
    if (p.unidade_venda === 'kg' || !(precoP(p) > 0)) return tocar(p);
    const atual = noCarrinho(p.id);
    const v = await teclado({ titulo: p.nome, sub: 'Quantidade no carrinho', modo: 'un', preco: precoP(p), inicial: atual || null, confirmarTexto: 'Confirmar', permitirZero: true });
    if (v === null) return;
    car.itens = car.itens.filter(i => i.produto_id !== p.id || i.unidade !== 'un');
    if (v > 0) car.itens.push({ chave: Date.now(), produto_id: p.id, nome: p.nome, unidade: 'un', preco_unitario: precoP(p), quantidade: v });
    mudou();
  }
  async function editarQtd(item) {
    if (item.unidade === 'kg') return pesar(produtos.find(x => x.id === item.produto_id) || {}, item);
    const v = await teclado({ titulo: item.nome, sub: 'Quantidade', modo: 'un', preco: item.preco_unitario, inicial: item.quantidade, permitirZero: true });
    if (v === null) return;
    if (v === 0) car.itens = car.itens.filter(i => i !== item); else item.quantidade = v;
    mudou();
  }
  async function editarPreco(item) {
    const v = await teclado({ titulo: `Preço de ${item.nome}`, sub: `Por ${item.unidade === 'kg' ? 'quilo' : 'unidade'} nesta venda`, modo: 'brl', inicial: item.preco_unitario, permitirZero: true });
    if (v === null) return;
    item.preco_unitario = r2(v); mudou();
  }

  const subtotal = () => r2(car.itens.reduce((a, i) => a + r2(i.quantidade * i.preco_unitario), 0));
  const descontoValor = () => {
    const s = subtotal(), d = car.desconto || {};
    const v = d.tipo === 'pct' ? r2(s * (+d.valor || 0) / 100) : r2(+d.valor || 0);
    return Math.min(Math.max(v, 0), s);
  };
  const total = () => r2(subtotal() - descontoValor());
  const nItens = () => car.itens.reduce((a, i) => a + (i.unidade === 'kg' ? 1 : i.quantidade), 0);

  async function editarDesconto() {
    let tipo = car.desconto?.tipo || 'rs';
    const corpo = h('div', { class: 'coluna' });
    corpo.innerHTML = `<div class="seg" role="group" aria-label="Tipo de desconto"><button type="button" data-t="rs">Em reais (R$)</button><button type="button" data-t="pct">Em porcentagem (%)</button></div>
      <div class="campo"><label for="desc-v">Desconto</label><div class="com-afixo"><input id="desc-v" class="num" inputmode="decimal" autocomplete="off"><span class="afixo suf"></span></div></div>
      <div class="lista-def" id="desc-res"></div>`;
    const inp = $('#desc-v', corpo), res = $('#desc-res', corpo);
    const marcar = () => {
      $$('[data-t]', corpo).forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tipo));
      $('.afixo', corpo).textContent = tipo === 'pct' ? '%' : 'R$';
      const v = paraNumero(inp.value) || 0, s = subtotal();
      const d = Math.min(tipo === 'pct' ? r2(s * v / 100) : v, s);
      res.innerHTML = `<dt>Subtotal</dt><dd>${brl(s)}</dd><dt>Desconto</dt><dd class="perigo-t">−${brl(d)}</dd><dt>Total</dt><dd>${brl(s - d)}</dd>`;
    };
    inp.value = car.desconto?.valor ? String(car.desconto.valor).replace('.', ',') : '';
    corpo.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tipo = b.dataset.t; marcar(); inp.focus(); } });
    inp.addEventListener('input', marcar);
    marcar();
    const r = await modal({ titulo: 'Desconto', largura: 'estreito', corpo,
      aoAbrir: ({ dlg }) => { inp.focus(); inp.select(); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('.dlg-acoes .btn:last-child', dlg).click(); } }); },
      acoes: [{ rotulo: 'Remover', valor: 'remover', tipo: 'fantasma' }, { rotulo: 'Aplicar', tipo: 'primario', aoClicar: () => {
        const v = paraNumero(inp.value) || 0;
        if (v < 0 || (tipo === 'pct' && v > 100)) { toast('Desconto inválido.', 'erro'); return false; }
        if (tipo === 'rs' && v > subtotal()) { toast('O desconto é maior que o valor dos itens.', 'erro'); return false; }
        return { tipo, valor: v };
      } }] });
    if (r === 'remover') car.desconto = { tipo: 'rs', valor: 0 };
    else if (r) car.desconto = r;
    else return;
    mudou();
  }
  async function editarCliente() {
    const r = await formulario([
      { nome: 'cliente', rotulo: 'Cliente', largura: 'inteira', placeholder: 'Nome (opcional)', maxlength: 80 },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', largura: 'inteira', placeholder: 'Ex.: sem farofa, entrega às 13h', maxlength: 300 }
    ], { cliente: car.cliente, observacao: car.observacao }, { titulo: 'Cliente e observação', salvarTexto: 'Pronto', largura: 'estreito' });
    if (!r) return;
    car.cliente = r.cliente || ''; car.observacao = r.observacao || ''; mudou();
  }
  async function limpar(perguntar = true) {
    if (perguntar && car.itens.length && !await confirmar('Tirar todos os itens do carrinho?', { titulo: 'Limpar carrinho', sim: 'Limpar', perigo: true })) return;
    car = vazioCarrinho(); mudou(); desenharAvisos();
  }

  // ---------------------------------------------------------------- carrinho: desenho
  function htmlCarrinho(folha = false) {
    const s = subtotal(), d = descontoValor(), t = total();
    const itens = car.itens.map((i, k) => `<div class="carrinho-item" data-k="${k}">
        <div><div class="carrinho-item-nome">${esc(i.nome)}</div>
          <button type="button" class="carrinho-item-det link-mudo" data-acao="preco" title="Alterar o preço desta venda">${brl(i.preco_unitario)}/${i.unidade}</button></div>
        <div class="carrinho-item-sub">${brl(r2(i.quantidade * i.preco_unitario))}</div>
        <div class="carrinho-item-acoes">
          <div class="passo">
            <button type="button" data-acao="menos" aria-label="Diminuir">${ico(i.unidade === 'un' && i.quantidade <= 1 ? 'lixo' : 'menos', 'p')}</button>
            <button type="button" class="passo-v" data-acao="qtd" aria-label="Alterar quantidade">${i.unidade === 'kg' ? qtd(i.quantidade, 'kg') : num(i.quantidade, 0)}</button>
            <button type="button" data-acao="mais" aria-label="Aumentar">${ico('mais', 'p')}</button>
          </div>
          <button type="button" class="btn fantasma perigo peq btn-ic" data-acao="tirar" aria-label="Remover ${esc(i.nome)}" title="Remover">${ico('fechar', 'p')}</button>
        </div></div>`).join('');
    const extras = [];
    if (car.cliente || car.observacao) extras.push(`<button type="button" class="carrinho-extra" data-acao="cliente">${ico('usuario', 'p')}<span class="corta">${esc([car.cliente, car.observacao].filter(Boolean).join(' · '))}</span></button>`);
    return `<div class="carrinho-topo"><h2>Carrinho${car.itens.length ? ` <span class="selo sem-ponto">${num(nItens(), 0)}</span>` : ''}</h2>
        <div class="linha">${car.itens.length ? `<button type="button" class="btn fantasma peq" data-acao="limpar">${ico('lixo', 'p')}Limpar</button>` : ''}
        ${folha ? '' : ''}</div></div>
      <div class="carrinho-lista">${car.itens.length ? itens : `<div class="carrinho-vazio">${ico('carrinho', 'g')}<span>Toque nos produtos para adicionar.</span>${ultima() ? '<button type="button" class="btn sec peq" data-acao="repetir">' + ico('atualizar', 'p') + 'Repetir última venda</button>' : ''}</div>`}</div>
      <div class="carrinho-resumo">
        ${extras.join('')}
        <div class="carrinho-opcoes">
          <button type="button" class="chip" data-acao="desconto" ${car.itens.length ? '' : 'disabled'}>${ico('porcento', 'p')}${d > 0 ? `Desconto −${brl(d)}` : 'Desconto'}</button>
          <button type="button" class="chip" data-acao="cliente">${ico('usuario', 'p')}${car.cliente ? esc(car.cliente) : 'Cliente / obs.'}</button>
        </div>
        ${d > 0 ? `<div class="carrinho-linha"><span>Subtotal</span><span>${brl(s)}</span></div><div class="carrinho-linha"><span>Desconto</span><span class="perigo-t">−${brl(d)}</span></div>` : ''}
        <div class="carrinho-total"><span>Total</span><b>${brl(t)}</b></div>
        ${car.antecipados.length ? car.antecipados.map(a => `<div class="carrinho-linha"><span>Sinal já pago (${esc(a.forma_nome || 'antecipado')})</span><span class="ok-t">${brl(a.valor)}</span></div>`).join('') + `<div class="carrinho-linha forte"><span>Falta receber</span><span>${brl(Math.max(t - car.antecipados.reduce((x, a) => x + a.valor, 0), 0))}</span></div>` : ''}
        <button type="button" class="btn grande bloco" data-acao="receber" ${car.itens.length ? '' : 'disabled'}>${ico('dinheiro')}Receber${t > 0 ? ' ' + brl(t) : ''}<kbd class="so-computador">Enter</kbd></button>
      </div>`;
  }
  function montarCarrinho(cont, folha) {
    cont.innerHTML = htmlCarrinho(folha);
    if (!cont._ligado) {
      cont._ligado = true;
      cont.addEventListener('click', e => {
        const b = e.target.closest('[data-acao]'); if (!b) return;
        const k = b.closest('[data-k]')?.dataset.k;
        const item = k !== undefined ? car.itens[+k] : null;
        switch (b.dataset.acao) {
          case 'mais': if (item.unidade === 'kg') editarQtd(item); else { item.quantidade += 1; mudou(); } break;
          case 'menos': if (item.unidade === 'kg') editarQtd(item); else { item.quantidade -= 1; if (item.quantidade <= 0) car.itens.splice(+k, 1); mudou(); } break;
          case 'qtd': editarQtd(item); break;
          case 'preco': editarPreco(item); break;
          case 'tirar': car.itens.splice(+k, 1); mudou(); break;
          case 'limpar': limpar(); break;
          case 'desconto': editarDesconto(); break;
          case 'cliente': editarCliente(); break;
          case 'repetir': repetir(); break;
          case 'receber': receber(); break;
        }
      });
    }
  }
  function desenharCarrinhos() {
    for (const c of montados) montarCarrinho(c.el, c.folha);
    const t = total();
    const barra = $('#pdv-barra', el);
    barra.innerHTML = `<button type="button" class="pdv-barra-total" data-ver>
        <small>${car.itens.length ? `${num(nItens(), 0)} ${nItens() === 1 ? 'item' : 'itens'} · ver carrinho ${ico('cima', 'p')}` : 'Carrinho vazio'}</small><b>${brl(t)}</b></button>
      <button type="button" class="btn grande" data-receber ${car.itens.length ? '' : 'disabled'}>Receber</button>`;
  }
  $('#pdv-barra', el).addEventListener('click', e => {
    if (e.target.closest('[data-receber]')) receber();
    else if (e.target.closest('[data-ver]')) abrirFolha();
  });
  const lateral = $('#pdv-lateral', el);
  montados.add({ el: lateral, folha: false });

  let folhaAberta = null;
  async function abrirFolha() {
    const cont = h('div', { class: 'carrinho-folha' });
    const reg = { el: cont, folha: true };
    montados.add(reg);
    montarCarrinho(cont, true);
    folhaAberta = modal({ titulo: 'Carrinho', corpo: cont, aoAbrir: ({ fechar }) => { cont._fechar = fechar; } });
    cont.addEventListener('click', e => { if (e.target.closest('[data-acao=receber]')) cont._fechar?.(null); }, true);
    await folhaAberta;
    folhaAberta = null;
    montados.delete(reg);
  }

  // ---------------------------------------------------------------- repetir última venda
  function ultima() { try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMA) || 'null'); } catch { return null; } }
  function repetir() {
    const u = ultima(); if (!u?.itens?.length) return;
    for (const i of u.itens) {
      const p = produtos.find(x => x.id === i.produto_id);
      if (!p) continue;
      car.itens.push({ chave: Date.now() + Math.random(), produto_id: p.id, nome: p.nome, unidade: p.unidade_venda, preco_unitario: precoP(p) || +i.preco_unitario || 0, quantidade: i.quantidade });
    }
    mudou();
    toast('Itens da última venda no carrinho.', 'info');
  }

  // ---------------------------------------------------------------- pagamento
  async function receber() {
    if (!car.itens.length) return;
    if (!formas.length) { toast('Nenhuma forma de pagamento ativa. Cadastre em Configurações.', 'erro'); return; }
    const t = total();
    const antecipado = r2(car.antecipados.reduce((a, x) => a + x.valor, 0));
    if (antecipado - t > 0.009) { toast(`O sinal (${brl(antecipado)}) é maior que o total. Ajuste os itens ou o desconto.`, 'erro'); return; }
    const aReceber = r2(t - antecipado);
    // pagamentos: [{forma, valor, recebido}]
    const pags = [];
    const corpo = h('div', { class: 'pag' });
    const falta = () => r2(aReceber - pags.reduce((a, p) => a + (+p.valor || 0), 0));
    const formaPadrao = formas.find(f => f.tipo === 'dinheiro') || formas[0];
    if (aReceber > 0 && formas.length === 1) pags.push({ forma: formaPadrao, valor: aReceber, recebido: null });

    corpo.innerHTML = `<div class="pag-total"><span>Total</span><b>${brl(t)}</b></div>
      ${antecipado > 0 ? `<div class="aviso ok">${ico('ok', 'p')}<span>Sinal já pago: <b>${brl(antecipado)}</b>. Falta receber ${brl(aReceber)}.</span></div>` : ''}
      <div class="formas" id="pag-formas">${formas.map(f => `<button type="button" class="forma" data-f="${f.id}" aria-pressed="false">${ico(ICONE_FORMA[f.tipo] || 'recibo')}${esc(f.nome)}${+f.taxa_pct ? `<small>taxa ${num(f.taxa_pct, 2)}%</small>` : ''}</button>`).join('')}</div>
      <p class="nota pag-dica"><span>Toque na forma de pagamento.</span><button type="button" class="link" data-dividir>${ico('mais', 'p')}Dividir em mais de uma forma</button></p>
      <div id="pag-linhas" class="pag-linhas"></div>
      <div id="pag-rodape"></div>`;
    const linhas = $('#pag-linhas', corpo), rodape = $('#pag-rodape', corpo);
    let btnFinal = null, dividir = false;

    function desenharPag() {
      $$('.forma', corpo).forEach(b => b.setAttribute('aria-pressed', pags.some(p => p.forma.id === +b.dataset.f)));
      linhas.innerHTML = pags.map((p, k) => {
        const din = p.forma.tipo === 'dinheiro';
        const troco = din && p.recebido !== null && p.recebido !== undefined ? r2(p.recebido - p.valor) : null;
        const notas = [...new Set([p.valor, Math.ceil(p.valor / 10) * 10, 20, 50, 100, 200, Math.ceil(p.valor / 50) * 50, Math.ceil(p.valor / 100) * 100].filter(v => v >= p.valor))].sort((x, y) => x - y).slice(0, 4);
        return `<div class="pag-linha" data-k="${k}">
          <div class="pag-linha-topo">${ico(ICONE_FORMA[p.forma.tipo] || 'recibo')}<b class="cresce">${esc(p.forma.nome)}</b>
            ${pags.length > 1 ? `<div class="com-afixo tem-pre pag-valor"><span class="afixo pre">R$</span><input class="entrada num" inputmode="decimal" data-campo="valor" value="${esc(num(p.valor, 2).replace(/\./g, ''))}" aria-label="Valor em ${esc(p.forma.nome)}"></div>` : `<b class="pag-valor-fixo">${brl(p.valor)}</b>`}
            <button type="button" class="btn fantasma peq btn-ic" data-tirar aria-label="Tirar ${esc(p.forma.nome)}">${ico('fechar', 'p')}</button></div>
          ${din ? `<div class="pag-din">
              <div class="campo"><label for="pag-rec-${k}">Valor recebido</label><div class="com-afixo tem-pre"><span class="afixo pre">R$</span><input id="pag-rec-${k}" class="entrada num" inputmode="decimal" data-campo="recebido" value="${p.recebido ? esc(num(p.recebido, 2).replace(/\./g, '')) : ''}" placeholder="${esc(num(p.valor, 2))}"></div></div>
              <div class="valores-rapidos">${notas.map((v, i) => `<button type="button" data-nota="${v}">${i === 0 ? 'Exato' : brl(v).replace(',00', '')}</button>`).join('')}</div>
              ${troco !== null ? (troco >= 0 ? `<div class="troco"><span>Troco</span><b>${brl(troco)}</b></div>` : `<div class="troco falta"><span>Recebido a menos</span><b>${brl(-troco)}</b></div>`) : ''}
            </div>` : ''}
          ${p.forma.tipo === 'pix' && !pixConfigurado(ctx.config) ? `<div class="aviso alerta">${ico('alerta', 'p')}<span>Pix sem chave cadastrada: não haverá QR Code. <a class="link" href="#/configuracoes?aba=pix">Configurar</a> ou registre assim mesmo.</span></div>` : ''}
        </div>`;
      }).join('');
      desenharRodape();
    }
    function desenharRodape() {
      const f = falta();
      const trocoTotal = pags.reduce((a, p) => a + (p.forma.tipo === 'dinheiro' && p.recebido > p.valor ? p.recebido - p.valor : 0), 0);
      rodape.innerHTML = !pags.length ? '' : Math.abs(f) < 0.005
        ? (pags.length > 1 ? `<div class="pag-status ok">${ico('ok', 'p')}Pagamento completo${trocoTotal > 0 ? ` · troco ${brl(trocoTotal)}` : ''}</div>` : '')
        : f > 0 ? `<div class="pag-status alerta">${ico('alerta', 'p')}Falta <b>${brl(f)}</b><button type="button" class="btn peq sec" data-completar>Completar na última forma</button></div>`
          : `<div class="pag-status perigo">${ico('alerta', 'p')}Passou <b>${brl(-f)}</b> do total. Ajuste os valores.</div>`;
      if (btnFinal) {
        const ok = Math.abs(f) < 0.005 && (aReceber === 0 || pags.length > 0) && !pags.some(p => p.forma.tipo === 'dinheiro' && p.recebido && p.recebido + 0.005 < p.valor);
        btnFinal.disabled = !ok;
      }
    }
    corpo.addEventListener('click', e => {
      const bf = e.target.closest('[data-f]');
      if (bf) {
        const forma = formas.find(f => f.id === +bf.dataset.f);
        const ja = pags.findIndex(p => p.forma.id === forma.id);
        if (ja >= 0) { if (pags.length > 1) { pags.splice(ja, 1); redistribuir(); } }
        else if (falta() > 0.004) pags.push({ forma, valor: falta(), recebido: null });
        else if (pags.length === 1 && !dividir) { pags[0] = { forma, valor: pags[0].valor, recebido: null }; }
        else { const v = r2(pags.at(-1).valor / 2); pags.at(-1).valor = r2(pags.at(-1).valor - v); pags.push({ forma, valor: v, recebido: null }); }
        desenharPag();
        $('[data-campo=recebido]', linhas)?.focus();
        return;
      }
      if (e.target.closest('[data-dividir]')) {
        dividir = !dividir;
        const bd = e.target.closest('[data-dividir]');
        bd.innerHTML = dividir ? `${ico('ok', 'p')}Dividindo: toque em outra forma` : `${ico('mais', 'p')}Dividir em mais de uma forma`;
        bd.classList.toggle('ativo', dividir);
        return;
      }
      const lin = e.target.closest('[data-k]');
      if (!lin) { if (e.target.closest('[data-completar]')) { const f = falta(); if (pags.length) { pags.at(-1).valor = r2(pags.at(-1).valor + f); desenharPag(); } } return; }
      const p = pags[+lin.dataset.k];
      if (e.target.closest('[data-tirar]')) { pags.splice(+lin.dataset.k, 1); redistribuir(); desenharPag(); return; }
      const nota = e.target.closest('[data-nota]');
      if (nota) { p.recebido = +nota.dataset.nota; desenharPag(); return; }
    });
    function redistribuir() { if (pags.length === 1) pags[0].valor = aReceber; }
    corpo.addEventListener('input', e => {
      const inp = e.target.closest('[data-campo]'); if (!inp) return;
      const p = pags[+inp.closest('[data-k]').dataset.k];
      const v = paraNumero(inp.value);
      if (inp.dataset.campo === 'valor') {
        p.valor = r2(v || 0);
        // com duas formas, a outra completa automaticamente
        if (pags.length === 2) { const o = pags.find(x => x !== p); o.valor = r2(Math.max(aReceber - p.valor, 0)); const io = $(`[data-k="${pags.indexOf(o)}"] [data-campo=valor]`, linhas); if (io) io.value = num(o.valor, 2).replace(/\./g, ''); }
      } else p.recebido = v;
      // atualiza troco sem redesenhar o campo em edição
      const lin = inp.closest('.pag-linha');
      const din = $('.pag-din', lin);
      if (din && p.forma.tipo === 'dinheiro') {
        $('.troco', din)?.remove();
        if (p.recebido) { const tr = r2(p.recebido - p.valor); din.insertAdjacentHTML('beforeend', tr >= 0 ? `<div class="troco"><span>Troco</span><b>${brl(tr)}</b></div>` : `<div class="troco falta"><span>Recebido a menos</span><b>${brl(-tr)}</b></div>`); }
      }
      desenharRodape();
    });
    corpo.addEventListener('change', e => { if (e.target.closest('[data-campo=valor]')) desenharPag(); });

    let resultado = null;
    await modal({
      titulo: 'Receber', sub: car.cliente ? `Cliente: ${car.cliente}` : `${num(nItens(), 0)} ${nItens() === 1 ? 'item' : 'itens'}`, largura: 'largo', corpo,
      aoAbrir: ({ dlg }) => {
        btnFinal = $('.dlg-acoes .btn:last-child', dlg);
        desenharPag();
        btnFinal.focus();
        dlg.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.target.closest('textarea') && !e.target.closest('.dlg-acoes')) {
            e.preventDefault();
            if (!btnFinal.disabled) btnFinal.click();
          }
        });
      },
      acoes: [{ rotulo: 'Voltar', valor: null, tipo: 'sec' }, {
        rotulo: 'Finalizar venda', tipo: 'primario',
        aoClicar: async () => {
          if (Math.abs(falta()) >= 0.005) { toast('A soma dos pagamentos não fecha com o total.', 'erro'); return false; }
          const payload = {
            itens: car.itens.map(i => ({ produto_id: i.produto_id, quantidade: r3(i.quantidade), preco_unitario: r2(i.preco_unitario) })),
            pagamentos: [
              ...car.antecipados.map(a => ({ forma_id: a.forma_id, valor: r2(a.valor), antecipado: true })),
              ...pags.filter(p => p.valor > 0).map(p => ({ forma_id: p.forma.id, valor: r2(p.valor), troco: p.forma.tipo === 'dinheiro' && p.recebido > p.valor ? r2(p.recebido - p.valor) : 0 }))
            ],
            desconto: descontoValor(),
            cliente: car.cliente || null,
            observacao: car.observacao || null
          };
          if (car.encomenda_id) payload.encomenda_id = car.encomenda_id;
          try {
            resultado = await ctx.rpc('registrar_venda', { p: payload });
          } catch (e) { toast(mensagemErro(e), 'erro'); return false; }
          return true;
        }
      }]
    });
    if (!resultado) return;
    // sucesso
    const pixValor = r2(pags.filter(p => p.forma.tipo === 'pix').reduce((a, p) => a + p.valor, 0));
    const troco = r2(pags.reduce((a, p) => a + (p.forma.tipo === 'dinheiro' && p.recebido > p.valor ? p.recebido - p.valor : 0), 0));
    localStorage.setItem(CHAVE_ULTIMA, JSON.stringify({ itens: car.itens.map(i => ({ produto_id: i.produto_id, quantidade: i.quantidade })), venda_id: resultado.venda_id }));
    car = vazioCarrinho(); mudou(); desenharAvisos();
    toast(`Venda nº ${resultado.venda_id} registrada: ${brl(resultado.total)}${troco > 0 ? ` · troco ${brl(troco)}` : ''}.`);
    if (pixValor > 0 && resultado.status === 'pendente') {
      const r = await mostrarPix(ctx, { valor: pixValor, vendaId: resultado.venda_id, txid: novoTxid() });
      if (r === 'recebido') toast(`Pix da venda nº ${resultado.venda_id} confirmado.`);
      else toast('Pix pendente. Confirme depois em Vendas do dia.', 'info');
    }
    carregar();
  }

  // ---------------------------------------------------------------- encomenda pela URL
  async function carregarEncomenda(id) {
    try {
      const enc = await ctx.q('encomendas').select('*').eq('id', id).maybeSingle();
      if (!enc) { toast('Encomenda não encontrada.', 'erro'); return; }
      if (enc.status === 'entregue' || enc.status === 'cancelada') { toast(`Esta encomenda já está ${enc.status}.`, 'erro'); return; }
      const itens = await ctx.q('itens_encomenda').select('*').eq('encomenda_id', id).order('id');
      if (car.itens.length && car.encomenda_id !== enc.id && !await confirmar('O carrinho tem itens. Trocar pelos itens da encomenda?', { titulo: 'Entregar encomenda', sim: 'Trocar' })) return;
      const forma = formas.find(f => f.id === enc.sinal_forma_id) || (await ctx.q('formas_pagamento').select('*').eq('id', enc.sinal_forma_id || 0).maybeSingle());
      car = vazioCarrinho();
      car.encomenda_id = enc.id; car.encomenda_cliente = enc.cliente; car.cliente = enc.cliente || '';
      car.observacao = enc.observacao || '';
      for (const i of itens) {
        const p = produtos.find(x => x.id === i.produto_id) || {};
        car.itens.push({ chave: i.id, produto_id: i.produto_id, nome: p.nome || 'Produto', unidade: p.unidade_venda || 'un', preco_unitario: +i.preco_unitario, quantidade: +i.quantidade });
      }
      if (+enc.sinal > 0 && enc.sinal_forma_id) car.antecipados = [{ forma_id: enc.sinal_forma_id, forma_nome: forma?.nome || 'sinal', valor: +enc.sinal, antecipado: true }];
      mudou(); desenharAvisos();
      toast(`Encomenda de ${enc.cliente} no carrinho.`, 'info');
    } catch (e) { toast(mensagemErro(e), 'erro'); }
  }

  // ---------------------------------------------------------------- teclado (desktop)
  const teclas = e => {
    if (document.querySelector('dialog[open]')) return;
    const emCampo = e.target.closest('input,textarea,select,[contenteditable]');
    if (e.key === '/' && !emCampo) { e.preventDefault(); campoBusca.focus(); campoBusca.select(); }
    else if (e.key === 'Enter' && !emCampo && !e.target.closest('button,a') && car.itens.length) { e.preventDefault(); receber(); }
    else if (e.key === 'Escape' && document.activeElement === campoBusca) campoBusca.blur();
  };
  document.addEventListener('keydown', teclas);

  // ---------------------------------------------------------------- partida
  desenharCarrinhos();
  desenharAvisos();
  await carregar();
  verCaixa();
  const idEnc = +ctx.query.get('encomenda');
  if (idEnc) { history.replaceState(null, '', '#/vender'); await carregarEncomenda(idEnc); }

  return () => { document.removeEventListener('keydown', teclas); clearTimeout(timerLongo); };
}
