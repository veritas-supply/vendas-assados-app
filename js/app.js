/* app.js · casca do aplicativo: sessão, roteador por hash, menu, tema, gaveta e service worker.

   Rotas: #/<rota>[/<param>…][?a=1&b=2]. Cada tela é um módulo js/modulos/<rota>.js com:
     export async function render(el, ctx) { … }      // obrigatório
     export const titulo = 'Texto do topo';            // opcional (senão usa o rótulo do menu)
   `render` pode devolver uma função de limpeza, chamada ao sair da tela (ex.: parar intervalos).
   Se o arquivo não existir, aparece "Em construção"; se der erro, aparece o erro (o app não quebra).

   ctx (o mesmo objeto em todas as telas):
     ctx.sb, ctx.rpc(nome, args), ctx.q(tabela)      → ver sb.js
     ctx.config                                       → linha de `configuracoes` (nome_negocio, pix_*, impostos_pct…)
     await ctx.recarregarConfig()                     → relê `configuracoes` e atualiza o nome na lateral
     ctx.usuario                                      → { id, email }
     ctx.rota, ctx.params (array), ctx.query (URLSearchParams)
     ctx.ir('vendas/12')                              → navega (muda o hash)
     ctx.titulo('Texto')                              → troca o título do topo
     ctx.ehCelular()                                  → largura < 980px
     ctx.tema() / ctx.alternarTema()                  → 'claro' | 'escuro'
     ctx.sair()                                       → encerra a sessão
     ctx.demo                                         → true no modo demo

   Modo demo (sem Supabase): abra com ?demo=1 (grava localStorage.va_demo = '1'); ?demo=0 desliga;
   ?demo=reset recria os dados de exemplo. Ver js/demo.js. */

import { sb, conectar, rpc, q, modoDemo, chaveSalva, mensagemErro } from './sb.js';
import { DOMINIO_USUARIO } from './config.js';
import { $, $$, ico, esc, toast, carregando } from './ui.js';

export const MENU = [
  { grupo: 'Operação', itens: [
    { rota: 'painel', rotulo: 'Início', icone: 'casa' },
    { rota: 'vender', rotulo: 'Vender', icone: 'carrinho' },
    { rota: 'vendas', rotulo: 'Vendas do dia', icone: 'recibo' },
    { rota: 'encomendas', rotulo: 'Encomendas', icone: 'agenda' },
    { rota: 'caixa', rotulo: 'Caixa', icone: 'caixa' }
  ] },
  { grupo: 'Compras e insumos', itens: [
    { rota: 'insumos', rotulo: 'Insumos', icone: 'pacote' },
    { rota: 'compras', rotulo: 'Compras', icone: 'sacola' },
    { rota: 'fornecedores', rotulo: 'Fornecedores', icone: 'caminhao' }
  ] },
  { grupo: 'Gestão', itens: [
    { rota: 'produtos', rotulo: 'Produtos e preços', icone: 'etiqueta' },
    { rota: 'despesas', rotulo: 'Despesas', icone: 'despesa' },
    { rota: 'resultados', rotulo: 'Resultados', icone: 'grafico' }
  ] },
  { grupo: 'Sistema', itens: [
    { rota: 'configuracoes', rotulo: 'Configurações', icone: 'engrenagem' }
  ] }
];
// Rotas antigas: #/estoque virou #/insumos; a tela de produção deixou de existir (a venda baixa os insumos).
const REDIRECIONA = { estoque: 'insumos', producao: 'painel' };
const ROTULOS = Object.fromEntries(MENU.flatMap(g => g.itens.map(i => [i.rota, i.rotulo])));
const CELULAR = matchMedia('(max-width: 979.98px)');
const ehCelular = () => CELULAR.matches;
const rotaInicial = () => (ehCelular() ? 'vender' : 'painel');

// ------------------------------------------------------------------ modo demo pela URL
(() => {
  const p = new URLSearchParams(location.search);
  if (!p.has('demo')) return;
  const v = p.get('demo');
  if (v === '0') { localStorage.removeItem('va_demo'); localStorage.removeItem('va_demo_sessao'); }
  else { localStorage.setItem('va_demo', '1'); if (v === 'reset') localStorage.removeItem('va_demo_dados'); }
  p.delete('demo');
  history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
})();

// ------------------------------------------------------------------ tema
const tema = () => document.documentElement.getAttribute('data-tema') === 'escuro' ? 'escuro' : 'claro';
function pintarBotoesTema() {
  const t = tema();
  $$('[data-acao=tema]').forEach(b => {
    b.innerHTML = ico(t === 'escuro' ? 'sol' : 'lua');
    b.setAttribute('aria-label', t === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro');
    b.title = b.getAttribute('aria-label');
  });
}
function alternarTema() {
  const novo = tema() === 'escuro' ? 'claro' : 'escuro';
  const html = document.documentElement;
  html.classList.add('trocando-tema');
  html.setAttribute('data-tema', novo);
  localStorage.setItem('va_tema', novo);
  pintarBotoesTema();
  setTimeout(() => html.classList.remove('trocando-tema'), 300);
  return novo;
}

// ------------------------------------------------------------------ contexto compartilhado
const ctx = {
  get sb() { return sb; },
  rpc, q,
  config: {},
  usuario: null,
  rota: '', params: [], query: new URLSearchParams(),
  demo: false,
  ir: destino => { location.hash = '#/' + String(destino).replace(/^#?\/?/, ''); },
  titulo: texto => { $('#titulo-pagina').textContent = texto; document.title = `${texto} · ${ctx.config.nome_negocio || 'Vendas de Assados'}`; },
  ehCelular,
  tema, alternarTema,
  sair: async () => {
    saindo = true; // o evento SIGNED_OUT chega antes do fim do signOut: só mostra o login quando terminar
    try { await sb?.auth.signOut(); } catch { /* sem rede: limpa local */ }
    saindo = false;
    mostrarLogin();
  },
  recarregarConfig
};
window.__ctx = ctx; // ajuda na depuração pelo console

async function recarregarConfig() {
  try {
    ctx.config = (await q('configuracoes').select('*').maybeSingle()) || {};
  } catch (e) {
    toast('Não foi possível ler as configurações: ' + e.message, 'erro');
  }
  const nome = ctx.config.nome_negocio || 'Meu Assados';
  $$('[data-nome-negocio]').forEach(el => { el.textContent = nome; });
  localStorage.setItem('va_nome', nome);
  return ctx.config;
}

// ------------------------------------------------------------------ login
function mostrarLogin(msg) {
  iniciado = false;
  try { limpeza?.(); } catch { /* ignora */ }
  limpeza = null;
  $('#app').replaceChildren();
  $('#casca').hidden = true;
  $('#tela-login').hidden = false;
  document.title = 'Entrar · Vendas de Assados';
  const precisaChave = !modoDemo() && !chaveSalva();
  $('#campo-chave').hidden = !precisaChave;
  $('#login-chave').required = precisaChave;
  $('#login-pe').textContent = modoDemo() ? 'Modo demonstração: qualquer usuário e senha entram.' : 'Vendas de assados';
  const erro = $('#login-erro');
  erro.hidden = !msg; erro.textContent = msg || '';
  setTimeout(() => $('#login-email').focus(), 50);
}

$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.currentTarget, botao = $('button[type=submit]', f), erro = $('#login-erro');
  // a chave só conta se o campo estiver à mostra (senão cria um segundo cliente com a mesma sessão)
  // Aceita só um nome: "ze" vira "ze@assados.app" (o Supabase exige formato de e-mail, mas ele não precisa existir).
  const usuario = f.email.value.trim().toLowerCase();
  const email = usuario && !usuario.includes('@') ? `${usuario}@${DOMINIO_USUARIO}` : usuario, senha = f.senha.value, chave = $('#campo-chave').hidden ? '' : f.chave.value.trim();
  erro.hidden = true;
  if (!email || !senha) { erro.textContent = 'Informe o usuário e a senha.'; erro.hidden = false; return; }
  if (!$('#campo-chave').hidden && !chave) { erro.textContent = 'Informe a chave pública (anon) do Supabase.'; erro.hidden = false; f.chave.focus(); return; }
  botao.classList.add('ocupado'); botao.disabled = true;
  try {
    if (!sb || chave) { await conectar(chave || undefined); ligarAuth(); }
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw error;
    f.senha.value = '';
    await iniciar(data.session);
  } catch (err) {
    erro.textContent = mensagemErro(err); erro.hidden = false;
  } finally { botao.classList.remove('ocupado'); botao.disabled = false; }
});

// ------------------------------------------------------------------ sessão
let iniciado = false, authLigado = false, saindo = false;
function ligarAuth() {
  if (authLigado || !sb) return;
  authLigado = true;
  sb.auth.onAuthStateChange((evento, sessao) => {
    if (saindo) return;
    if (evento === 'SIGNED_OUT' || (!sessao && iniciado)) { iniciado = false; mostrarLogin(); }
  });
}

async function iniciar(sessao) {
  ctx.usuario = { id: sessao.user.id, email: sessao.user.email };
  ctx.demo = modoDemo();
  $('#conta-email').textContent = (sessao.user.email || '').replace('@' + DOMINIO_USUARIO, '');
  $('#conta-av').textContent = (sessao.user.email || '?').slice(0, 2);
  $('#tela-login').hidden = true;
  $('#casca').hidden = false;
  if (!iniciado) {
    iniciado = true;
    const chaveGarantia = 'va_garantido_' + sessao.user.id;
    if (!sessionStorage.getItem(chaveGarantia)) {
      try { await rpc('garantir_configuracao'); sessionStorage.setItem(chaveGarantia, '1'); }
      catch (e) { toast('Configuração inicial: ' + e.message, 'erro'); }
    }
    await recarregarConfig();
  }
  rotear();
}

// ------------------------------------------------------------------ menu e gaveta
function montarMenu() {
  $('#menu').innerHTML = MENU.map(g => `<div class="nav-grupo">${esc(g.grupo)}</div>` +
    g.itens.map(i => `<a class="nav-item" href="#/${i.rota}" data-rota="${i.rota}">${ico(i.icone)}<span>${esc(i.rotulo)}</span></a>`).join('')).join('');
}
function marcarMenu(rota) {
  $$('#menu .nav-item').forEach(a => {
    const ativo = a.dataset.rota === rota;
    a.classList.toggle('ativo', ativo);
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
function gaveta(abrir) {
  const aberta = abrir ?? !document.body.classList.contains('gaveta-aberta');
  document.body.classList.toggle('gaveta-aberta', aberta);
  $('#bt-menu').setAttribute('aria-expanded', aberta);
  $('#bt-menu').setAttribute('aria-label', aberta ? 'Fechar menu' : 'Abrir menu');
  if (aberta) setTimeout(() => $('#menu .nav-item.ativo, #menu .nav-item')?.focus(), 60);
}
$('#bt-menu').addEventListener('click', () => gaveta());
$('#veu').addEventListener('click', () => gaveta(false));
$('#menu').addEventListener('click', e => { if (e.target.closest('a')) gaveta(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('gaveta-aberta')) { gaveta(false); $('#bt-menu').focus(); } });
CELULAR.addEventListener('change', () => { if (!ehCelular()) gaveta(false); });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-acao]');
  if (!b) return;
  if (b.dataset.acao === 'tema') alternarTema();
  if (b.dataset.acao === 'sair') ctx.sair();
});

// ------------------------------------------------------------------ roteador
let limpeza = null, navegacao = 0;
function lerHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [caminho, busca = ''] = h.split('?');
  const partes = caminho.split('/').filter(Boolean).map(decodeURIComponent);
  return { rota: partes[0] || '', params: partes.slice(1), query: new URLSearchParams(busca) };
}

async function rotear() {
  if (!iniciado) return;
  let { rota, params, query } = lerHash();
  if (!rota) { history.replaceState(null, '', '#/' + rotaInicial()); rota = rotaInicial(); }
  if (!/^[a-z0-9-]+$/.test(rota)) rota = rotaInicial();
  if (REDIRECIONA[rota]) {
    rota = REDIRECIONA[rota];
    const q = query.toString();
    history.replaceState(null, '', `#/${[rota, ...params].join('/')}${q ? '?' + q : ''}`);
  }
  const minha = ++navegacao;
  // trocou de tela (link dentro de um modal, botão voltar do celular): fecha os modais abertos
  document.querySelectorAll('dialog[open]').forEach(d => d.dispatchEvent(new Event('cancel', { cancelable: true })));
  try { limpeza?.(); } catch { /* ignora */ }
  limpeza = null;
  Object.assign(ctx, { rota, params, query });
  marcarMenu(rota);
  ctx.titulo(ROTULOS[rota] || 'Vendas de Assados');
  document.querySelector('.dica')?.classList.remove('visivel');
  const el = $('#app');
  el.innerHTML = carregando();
  el.scrollTop = 0; scrollTo(0, 0);
  const url = `./modulos/${rota}.js`;
  let mod;
  try {
    mod = await import(url);
  } catch (e) {
    if (minha !== navegacao) return;
    const existe = await fetch(new URL(url, import.meta.url), { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false);
    el.innerHTML = existe ? cartaoErro(e) : cartaoObra(rota);
    return;
  }
  if (minha !== navegacao) return;
  if (mod.titulo) ctx.titulo(mod.titulo);
  const area = document.createElement('div');
  area.className = 'entra';
  el.replaceChildren(area);
  try {
    const r = await mod.render(area, ctx);
    if (minha !== navegacao) { if (typeof r === 'function') r(); return; }
    if (typeof r === 'function') limpeza = r;
  } catch (e) {
    console.error(e);
    if (minha === navegacao) el.innerHTML = cartaoErro(e);
  }
}

function cartaoObra(rota) {
  return `<div class="cartao obra entra"><span class="vazio-ic">${ico('obra', 'g')}</span>
    <h2>${esc(ROTULOS[rota] || 'Tela')} em construção</h2>
    <p>Esta tela ainda está sendo preparada. As outras partes do sistema continuam funcionando.</p>
    <p class="mt-2"><a class="btn sec" href="#/${rotaInicial()}">Voltar ao início</a></p></div>`;
}
function cartaoErro(e) {
  console.error(e);
  return `<div class="cartao obra entra"><span class="vazio-ic" style="background:var(--perigo-fundo);color:var(--perigo)">${ico('alerta', 'g')}</span>
    <h2>Não foi possível abrir esta tela</h2><p>${esc(mensagemErro(e))}</p>
    <p class="mt-2"><button class="btn sec" type="button" onclick="location.reload()">${ico('atualizar', 'p')}Recarregar</button></p>
    ${e?.stack ? `<pre>${esc(String(e.stack).split('\n').slice(0, 4).join('\n'))}</pre>` : ''}</div>`;
}
addEventListener('hashchange', rotear);

// ------------------------------------------------------------------ topo: data e rede
function atualizarTopo() {
  const d = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  $('#topo-data').textContent = d.charAt(0).toUpperCase() + d.slice(1);
  $('#status-rede').hidden = navigator.onLine;
}
addEventListener('online', () => { atualizarTopo(); toast('Conexão restabelecida.', 'info'); });
addEventListener('offline', () => { atualizarTopo(); toast('Sem internet: as vendas não serão gravadas até voltar.', 'erro'); });

// ------------------------------------------------------------------ service worker e nova versão
function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return; // em desenvolvimento, sem cache
  navigator.serviceWorker.register('./sw.js').then(reg => {
    const avisar = w => {
      if (!navigator.serviceWorker.controller) return;
      const faixa = document.createElement('div');
      faixa.className = 'faixa-versao'; faixa.setAttribute('role', 'status');
      faixa.innerHTML = `<span>Nova versão disponível.</span><button class="btn peq" type="button">Recarregar</button>`;
      faixa.querySelector('button').addEventListener('click', () => w.postMessage('pular-espera'));
      document.body.append(faixa);
    };
    if (reg.waiting) avisar(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') avisar(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(e => console.warn('Service worker:', e));
  // Só recarrega quando uma versão nova substitui outra (na 1ª instalação o clients.claim() não deve recarregar a tela)
  let recarregando = false;
  const tinhaControlador = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinhaControlador && !recarregando) { recarregando = true; location.reload(); } });
}

// ------------------------------------------------------------------ partida
async function partida() {
  $$('[data-nome-negocio]').forEach(el => { el.textContent = localStorage.getItem('va_nome') || 'Meu Assados'; });
  pintarBotoesTema();
  montarMenu();
  atualizarTopo();
  registrarSW();
  try {
    await conectar();
  } catch (e) { return mostrarLogin(mensagemErro(e)); }
  if (!sb) return mostrarLogin();
  ligarAuth();
  const { data } = await sb.auth.getSession();
  if (data?.session) iniciar(data.session); else mostrarLogin();
}
partida();
