/* Service worker: guarda a casca do app em cache (abre rápido e sem rede).
   A API do Supabase (*.supabase.co) vai SEMPRE pela rede.
   A cada deploy, troque VERSAO: o app mostra "Nova versão disponível" e recarrega ao tocar. */
const VERSAO = 'va-2026-12-21-2';
const CASCA = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/pdv.css', 'css/operacao.css', 'css/gestao.css',
  'js/config.js', 'js/sb.js', 'js/ui.js', 'js/graficos.js', 'js/pix.js', 'js/app.js', 'js/operacao.js', 'js/gestao.js',
  'js/modulos/caixa.js', 'js/modulos/compras.js', 'js/modulos/configuracoes.js', 'js/modulos/despesas.js', 'js/modulos/encomendas.js', 'js/modulos/estoque.js', 'js/modulos/fornecedores.js', 'js/modulos/painel.js', 'js/modulos/producao.js', 'js/modulos/produtos.js', 'js/modulos/resultados.js', 'js/modulos/vendas.js', 'js/modulos/vender.js',
  'vendor/supabase.js', 'vendor/qrcode.js',
  'icones/icone.svg', 'icones/icone-192.png', 'icones/icone-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && !k.endsWith('-fontes')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'pular-espera') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return; // sempre rede

  // Fontes do Google: cache depois da primeira vez
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(VERSAO + '-fontes').then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return;

  // Navegação: rede primeiro (pega o index novo), cache se estiver sem internet
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }
  // Arquivos do app: cache primeiro; o que não estiver na casca (módulos das telas) entra no cache ao ser usado
  e.respondWith(caches.match(req).then(achado => achado || fetch(req).then(r => {
    if (r.ok && r.type === 'basic') { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(req, copia)); }
    return r;
  })));
});
