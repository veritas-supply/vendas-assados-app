/* ui.js · utilitários de interface (pt-BR). Sem dependências.

   ─── Formatação ────────────────────────────────────────────────────────────────────────────────
   brl(v)                    → "R$ 1.234,56"   (null/'' → "—")         brl(-5) → "-R$ 5,00"
   brlCurto(v)               → "R$ 850" · "R$ 1,2 mil" · "R$ 3,4 mi"  (eixos de gráfico, KPIs)
   num(v, casas = 0)         → "1.234" · num(2.5, 2) → "2,50"
   pct(v, casas = 1)         → "20,0%"   (v já em pontos percentuais: 20 = 20%)
   qtd(v, unidade)           → qtd(1.25,'kg') → "1,250 kg" · qtd(3,'un') → "3 un" · qtd(0.5,'l') → "0,5 l"
   data(d)                   → "21/12/2026"  (aceita 'AAAA-MM-DD' sem deslocar fuso, Date ou timestamp)
   dataHora(ts)              → "21/12/2026 14:05" · hora(ts) → "14:05" · dataCurta(d) → "21/12" · diaSemana(d) → "seg."
   hojeISO()                 → '2026-12-21' (dia de hoje em America/Sao_Paulo) · somarDias('2026-12-21', -7)
   paraNumero(txt)           → aceita "1.234,56", "1234,56", "1234.56", "R$ 12,50" → 1234.56 (vazio/ inválido → null)
   esc(txt)                  → escapa HTML

   ─── DOM ────────────────────────────────────────────────────────────────────────────────────────
   $(sel, raiz) / $$(sel, raiz)                     → querySelector / querySelectorAll (array)
   h('button', {class:'btn', onclick: fn, disabled: true}, 'Salvar', outroNo)  → Element
      attrs: class, style (string|obj), dataset (obj), on<evento> (função), html (innerHTML), booleanos.
   html`<b>${nome}</b> ${cru(svg)}`                 → string com os valores escapados (cru() marca como seguro)
   ico('mais', 'p')                                 → <svg> do ícone (nomes em ICONES; classe 'p' = 16px, 'g' = 24px)
   selo('Paga', 'ok'|'alerta'|'perigo'|'info'|'marca'|'') → <span class="selo …">
   vazio('Nenhuma venda hoje', {titulo, icone:'recibo', acao:'<button…>'}) → HTML do estado vazio
   carregando('Carregando vendas…')                 → HTML do estado carregando
   kpi({rotulo:'Vendido hoje', valor: brl(1234), sub:'12 vendas', delta: 8.5, spark: sparkline([...]), href:'#/vendas', destaque:false})
      → HTML do cartão de KPI (delta em %, positivo = sobe; deltaInvertido:true quando subir é ruim)
   baixar('vendas.csv', texto, 'text/csv')          → baixa um arquivo
   paraCSV(linhas, colunas?)                        → CSV com ';' e BOM (abre certo no Excel pt-BR)
   ocupado(botao, promessa | fn)                    → mostra o giro no botão (classe .ocupado) e o desabilita enquanto roda
   debounce(fn, ms)

   ─── Componentes ────────────────────────────────────────────────────────────────────────────────
   toast(msg, tipo = 'ok' | 'erro' | 'info', ms = 3200)

   await modal({ titulo, sub, corpo, acoes, largura: 'estreito'|'largo', aoAbrir })  → valor da ação ou null (fechou)
      corpo: string HTML ou Node. acoes: [{ rotulo, valor, tipo: 'primario'|'sec'|'perigo'|'fantasma', aoClicar }]
      aoClicar({dlg, corpo, botao}) pode ser async; se devolver false o modal fica aberto; se lançar, mostra toast de erro.
      aoAbrir({dlg, corpo, fechar}) roda depois de abrir (para ligar eventos). Esc e o X fecham com null.
      Foco preso dentro do modal; ao fechar devolve o foco ao elemento anterior. No celular vira folha de baixo.
        const ok = await modal({ titulo: 'Pix', corpo: qrSvg(codigo), acoes: [{rotulo:'Recebido', valor:true}] });

   await confirmar('Cancelar a venda nº 12?', { titulo, perigo: true, sim: 'Cancelar venda', nao: 'Voltar' }) → true/false

   await formulario(campos, valores, { titulo, sub, salvarTexto = 'Salvar', largura, aoSalvar }) → objeto ou null
      campos: [{ nome, rotulo, tipo, opcoes, obrigatorio, passo, ajuda, largura: 'meia'|'inteira',
                 placeholder, min, max, maxlength, prefixo, sufixo, unidade, casas, desabilitado,
                 visivel: (valoresAtuais) => bool, validar: (valor, todos) => 'mensagem' | null }]
      tipos: text | number | money | qtd | date | datetime | select | textarea | checkbox | tel | email | password
        number/money/qtd aceitam vírgula (inputmode decimal) e voltam como Number (vazio → null).
        money mostra "R$" e 2 casas; qtd mostra o sufixo `unidade` (padrão 'kg') e 3 casas (un → 0 casas).
        date → 'AAAA-MM-DD'; datetime → ISO com fuso (toISOString); checkbox → boolean; texto vazio → null.
        select: opcoes = [{valor, rotulo}] | [[valor, rotulo]] | ['a','b']; `vazio: 'Selecione…'` cria a opção em branco.
        O valor volta com o tipo original da opção (número continua número).
      aoSalvar(obj) (opcional, async): roda com o modal aberto; se lançar, mostra o erro no formulário e não fecha.
        const p = await formulario([
          { nome:'nome', rotulo:'Nome', obrigatorio:true, largura:'inteira' },
          { nome:'unidade_venda', rotulo:'Vende por', tipo:'select', opcoes:[['un','Unidade'],['kg','Quilo']] },
          { nome:'preco_venda', rotulo:'Preço', tipo:'money' },
          { nome:'ativo', rotulo:'Ativo', tipo:'checkbox' }
        ], produto, { titulo: 'Editar produto', aoSalvar: v => q('produtos').update(v).eq('id', produto.id) });

   camposHTML(campos, valores, idBase) → HTML dos campos (para formulários dentro da página)
   lerCampos(raiz, campos)             → { valores, erros } lidos de um formulário montado com camposHTML
   ligarCampos(raiz, campos)           → liga máscaras e `visivel` num formulário montado com camposHTML

   tabela(colunas, linhas, { vazio, aoClicar, rodape, classe, responsiva = true }) → Element (div.tabela-wrap)
      colunas: [{ titulo, campo | render(linha, i) → HTML string ou Node, alinhar: 'dir'|'centro', classe,
                  formato: 'brl'|'num'|'pct'|'data'|'dataHora'|'qtd' (qtd usa linha.unidade ou col.unidade),
                  principal: true (no celular vira o título do cartão), rotulo (rótulo no celular) }]
      Coluna de botões: use classe 'acoes' e devolva <div class="acoes-linha">…</div>; no celular ela fica no canto do cartão.
      rodape: [HTML por coluna] (linha de total). No celular (< 640px) cada linha vira um cartão.
        el.append(tabela([{titulo:'Produto', campo:'nome', principal:true}, {titulo:'Preço', campo:'preco_venda', formato:'brl', alinhar:'dir'}],
                         produtos, { aoClicar: p => editar(p), vazio: 'Nenhum produto' }));

   abas(el, [{ id, rotulo, cont }], aoTrocar(id), { inicial }) → { ativa(), trocar(id) }
      Desenha um tablist acessível (setas ←/→, Home/End) dentro de `el`. aoTrocar é chamado também na carga inicial. */

// ============================================================== Formatação
const fBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fNum = {};
const nf = (casas, max = casas) => (fNum[casas + ':' + max] ??= new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: max }));
const vazioNum = v => v === null || v === undefined || v === '' || Number.isNaN(Number(v));
export const TRACO = '—';

export function brl(v) {
  if (vazioNum(v)) return TRACO;
  return fBRL.format(Number(v)).replace(/\u00a0/g, ' ');
}
export function brlCurto(v) {
  if (vazioNum(v)) return TRACO;
  const n = Number(v), a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e6) return `${s}R$ ${nf(0, 1).format(a / 1e6)} mi`;
  if (a >= 1e3) return `${s}R$ ${nf(0, a >= 1e4 ? 0 : 1).format(a / 1e3)} mil`;
  return `${s}R$ ${nf(0, 0).format(a)}`;
}
export function num(v, casas = 0) {
  if (vazioNum(v)) return TRACO;
  return nf(casas).format(Number(v));
}
export function pct(v, casas = 1) {
  if (vazioNum(v)) return TRACO;
  return nf(casas).format(Number(v)) + '%';
}
export function qtd(v, unidade = 'un') {
  if (vazioNum(v)) return TRACO;
  const n = Number(v);
  if (unidade === 'kg') return nf(3).format(n) + ' kg';
  if (unidade === 'un' || unidade === 'cx' || unidade === 'pct') return nf(0, 3).format(n) + ' ' + unidade;
  return nf(0, 3).format(n) + ' ' + unidade;
}

function comoData(d) {
  if (d instanceof Date) return d;
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [a, m, dia] = d.split('-').map(Number);
    return new Date(a, m - 1, dia);
  }
  return new Date(d);
}
const fData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fDataCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const fHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const valida = d => d && !Number.isNaN(d.getTime());
export function data(d) { if (!d) return TRACO; const x = comoData(d); return valida(x) ? fData.format(x) : TRACO; }
export function dataCurta(d) { if (!d) return TRACO; const x = comoData(d); return valida(x) ? fDataCurta.format(x) : TRACO; }
export function hora(ts) { if (!ts) return TRACO; const x = comoData(ts); return valida(x) ? fHora.format(x) : TRACO; }
export function dataHora(ts) { if (!ts) return TRACO; const x = comoData(ts); return valida(x) ? `${fData.format(x)} ${fHora.format(x)}` : TRACO; }
export function diaSemana(d) { if (!d) return ''; const x = comoData(d); return valida(x) ? fSemana.format(x) : ''; }

const fISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export function hojeISO(d = new Date()) { return fISO.format(d); }
export function somarDias(iso, dias) {
  const x = comoData(iso); x.setDate(x.getDate() + dias);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function paraNumero(txt) {
  if (typeof txt === 'number') return Number.isFinite(txt) ? txt : null;
  if (txt === null || txt === undefined) return null;
  let s = String(txt).trim().replace(/[R$\s%]/g, '').replace(/[a-zA-Z]+$/, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "1.234" sem vírgula = milhar
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(t) { return t === null || t === undefined ? '' : String(t).replace(/[&<>"']/g, c => ESC[c]); }

// ============================================================== DOM
export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

class Cru { constructor(s) { this.s = String(s); } toString() { return this.s; } }
export const cru = s => new Cru(s);
export function html(partes, ...vals) {
  let out = partes[0];
  vals.forEach((v, i) => {
    if (Array.isArray(v)) out += v.map(x => (x instanceof Cru ? x.s : esc(x))).join('');
    else out += v instanceof Cru ? v.s : esc(v);
    out += partes[i + 1];
  });
  return out;
}

export function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const f of filhos.flat()) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return el;
}

// ícones (traço 24×24, mesma família da referência)
export const ICONES = {
  casa: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  carrinho: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  recibo: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  agenda: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/>',
  chama: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  caixa: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  pacote: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
  sacola: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  caminhao: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  etiqueta: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  despesa: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6"/>',
  grafico: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  engrenagem: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  lua: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  mais: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  menos: '<path d="M5 12h14"/>',
  fechar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  editar: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  lixo: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  ok: '<path d="M20 6 9 17l-5-5"/>',
  okCirculo: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  erro: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  cima: '<path d="m18 15-6-6-6 6"/>',
  direita: '<path d="m9 18 6-6-6-6"/>',
  esquerda: '<path d="m15 18-6-6 6-6"/>',
  sobe: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  desce: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  busca: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  enviar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  copiar: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  dinheiro: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  cartao: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  pix: '<path d="m12 2.5 4.2 4.2-4.2 4.2-4.2-4.2z"/><path d="m12 13.1 4.2 4.2-4.2 4.2-4.2-4.2z"/><path d="m2.5 12 4.2-4.2 4.2 4.2-4.2 4.2z"/><path d="m13.1 12 4.2-4.2 4.2 4.2-4.2 4.2z"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  usuario: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  loja: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
  porcento: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  camadas: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  banco: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  balanca: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  atualizar: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  obra: '<rect x="2" y="6" width="20" height="8" rx="1"/><path d="M17 14v7"/><path d="M7 14v7"/><path d="M17 3v3"/><path d="M7 3v3"/><path d="M10 14 2.3 6.3"/><path d="m14 6 7.7 7.7"/><path d="m8 6 8 8"/>',
  wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  arrastar: '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
  whatsapp: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/>'
};
export function ico(nome, classe = '') {
  return `<svg class="ico ${classe}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES[nome] || ''}</svg>`;
}

export function selo(texto, tipo = '') { return `<span class="selo ${tipo}">${esc(texto)}</span>`; }

export function vazio(msg = 'Nada por aqui ainda.', { titulo, icone = 'pacote', acao = '' } = {}) {
  return `<div class="vazio"><span class="vazio-ic">${ico(icone, 'g')}</span>${titulo ? `<b>${esc(titulo)}</b>` : ''}<span>${esc(msg)}</span>${acao}</div>`;
}
export function carregando(msg = 'Carregando…') {
  return `<div class="carregando" role="status" aria-live="polite"><span class="giro" aria-hidden="true"></span>${esc(msg)}</div>`;
}

export function kpi({ rotulo, valor, sub = '', delta = null, deltaInvertido = false, spark = '', href = '', destaque = false }) {
  let d = '';
  if (delta !== null && delta !== undefined && Number.isFinite(Number(delta))) {
    const n = Number(delta), bom = deltaInvertido ? n < 0 : n >= 0;
    d = `<span class="delta ${bom ? 'sobe' : 'desce'}">${ico(n >= 0 ? 'sobe' : 'desce')}${pct(Math.abs(n), 1)}</span>`;
  }
  const tag = href ? 'a' : 'div';
  return `<${tag} class="kpi${destaque ? ' destaque' : ''}"${href ? ` href="${esc(href)}"` : ''}>
    <span class="kpi-rot">${esc(rotulo)}</span>
    <span class="kpi-val">${valor}</span>
    ${spark ? `<span class="kpi-spark" aria-hidden="true">${spark}</span>` : ''}
    <span class="kpi-sub">${d}${sub ? `<span class="corta">${sub}</span>` : ''}</span>
  </${tag}>`;
}

export function baixar(nome, conteudo, mime = 'text/plain') {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome, style: 'display:none' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export function paraCSV(linhas, colunas) {
  const cols = colunas || [...new Set(linhas.flatMap(l => Object.keys(l)))];
  const cel = v => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    if (typeof v === 'object') v = JSON.stringify(v);
    v = String(v);
    return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return '\ufeff' + [cols.join(';'), ...linhas.map(l => cols.map(c => cel(l[c])).join(';'))].join('\r\n');
}
export async function ocupado(botao, promessa) {
  botao?.classList.add('ocupado'); if (botao) botao.disabled = true;
  try { return await (typeof promessa === 'function' ? promessa() : promessa); }
  finally { botao?.classList.remove('ocupado'); if (botao) botao.disabled = false; }
}
export function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ============================================================== Toast
let caixaToasts;
export function toast(msg, tipo = 'ok', ms = 3200) {
  if (!caixaToasts) {
    caixaToasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(caixaToasts);
  }
  const icone = { ok: 'okCirculo', erro: 'erro', info: 'info' }[tipo] || 'info';
  const el = h('div', { class: `toast ${tipo}`, role: tipo === 'erro' ? 'alert' : null, html: ico(icone) });
  el.append(h('span', {}, msg));
  caixaToasts.append(el);
  const tirar = () => { el.classList.add('saindo'); setTimeout(() => el.remove(), 200); };
  const t = setTimeout(tirar, tipo === 'erro' ? Math.max(ms, 5000) : ms);
  el.addEventListener('click', () => { clearTimeout(t); tirar(); });
}

// ============================================================== Modal
const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let idModal = 0;

export function modal({ titulo = '', sub = '', corpo = '', acoes = [], largura = '', aoAbrir } = {}) {
  return new Promise(resolve => {
    const antes = document.activeElement;
    const id = 'dlg' + (++idModal);
    const dlg = h('dialog', { class: `dlg ${largura}`, 'aria-labelledby': id + '-t' });
    dlg.innerHTML = `<div class="dlg-topo"><div><h2 id="${id}-t">${esc(titulo)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
      <button type="button" class="dlg-fechar" aria-label="Fechar">${ico('fechar')}</button></div>
      <div class="dlg-corpo"></div>${acoes.length ? '<div class="dlg-acoes"></div>' : ''}`;
    const elCorpo = $('.dlg-corpo', dlg);
    if (corpo instanceof Node) elCorpo.append(corpo); else elCorpo.innerHTML = corpo;
    let fechado = false;
    const fechar = valor => {
      if (fechado) return; fechado = true;
      dlg.classList.add('saindo');
      setTimeout(() => { dlg.close(); dlg.remove(); if (antes?.focus) antes.focus(); }, 170);
      resolve(valor === undefined ? null : valor);
    };
    const tiposBtn = { primario: '', sec: 'sec', perigo: 'perigo', fantasma: 'fantasma' };
    const elAcoes = $('.dlg-acoes', dlg);
    acoes.forEach((a, i) => {
      const tipo = a.tipo || (i === acoes.length - 1 ? 'primario' : 'sec');
      const b = h('button', { type: a.submit ? 'submit' : 'button', class: `btn ${tiposBtn[tipo] ?? ''}` }, a.rotulo);
      if (a.form) b.setAttribute('form', a.form);
      if (!a.submit) b.addEventListener('click', async () => {
        if (!a.aoClicar) return fechar(a.valor !== undefined ? a.valor : true);
        try {
          const r = await ocupado(b, () => a.aoClicar({ dlg, corpo: elCorpo, botao: b }));
          if (r !== false) fechar(r !== undefined ? r : (a.valor !== undefined ? a.valor : true));
        } catch (e) { toast(e.message || String(e), 'erro'); }
      });
      elAcoes.append(b);
    });
    $('.dlg-fechar', dlg).addEventListener('click', () => fechar(null));
    dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(null); });
    dlg.addEventListener('mousedown', e => { if (e.target === dlg) dlg._fora = true; });
    dlg.addEventListener('click', e => { if (e.target === dlg && dlg._fora) fechar(null); dlg._fora = false; });
    dlg.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const f = $$(FOCAVEIS, dlg).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const prim = f[0], ult = f[f.length - 1];
      if (e.shiftKey && document.activeElement === prim) { e.preventDefault(); ult.focus(); }
      else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); prim.focus(); }
    });
    document.body.append(dlg);
    dlg.showModal();
    const foco = $('[autofocus]', dlg) || $$(FOCAVEIS, elCorpo)[0] || $('.dlg-acoes .btn:last-child', dlg) || $('.dlg-fechar', dlg);
    foco?.focus();
    aoAbrir?.({ dlg, corpo: elCorpo, fechar });
  });
}

export function confirmar(msg, { titulo = 'Confirmar', perigo = false, sim = 'Confirmar', nao = 'Voltar' } = {}) {
  return modal({
    titulo, largura: 'estreito',
    corpo: `<p class="dlg-msg">${esc(msg)}</p>`,
    acoes: [{ rotulo: nao, valor: false, tipo: 'sec' }, { rotulo: sim, valor: true, tipo: perigo ? 'perigo' : 'primario' }]
  }).then(v => v === true);
}

// ============================================================== Campos de formulário
function normOpcoes(opcoes = []) {
  return opcoes.map(o => Array.isArray(o) ? { valor: o[0], rotulo: o[1] ?? String(o[0]) }
    : (o && typeof o === 'object') ? { valor: o.valor ?? o.id, rotulo: o.rotulo ?? o.nome ?? String(o.valor ?? o.id) }
    : { valor: o, rotulo: String(o) });
}
const casasDe = c => c.casas ?? (c.tipo === 'money' ? 2 : c.tipo === 'qtd' ? ((c.unidade || 'kg') === 'kg' ? 3 : 0) : null);
function valorParaInput(c, v) {
  if (v === null || v === undefined) return '';
  switch (c.tipo) {
    case 'money': case 'qtd': case 'number': {
      const casas = casasDe(c);
      const n = Number(v); if (!Number.isFinite(n)) return '';
      return casas === null ? String(n).replace('.', ',') : nf(casas, casas).format(n).replace(/\./g, '');
    }
    case 'date': return String(v).slice(0, 10);
    case 'datetime': {
      const d = new Date(v); if (Number.isNaN(d.getTime())) return '';
      const p = x => String(x).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    default: return String(v);
  }
}

export function camposHTML(campos, valores = {}, idBase = 'f' + (++idModal)) {
  return campos.map(c => {
    const id = `${idBase}-${c.nome}`;
    const v = valores?.[c.nome] ?? c.padrao;
    const larg = c.largura === 'inteira' || c.tipo === 'textarea' ? ' inteira' : '';
    const req = c.obrigatorio ? ' required aria-required="true"' : '';
    const dis = c.desabilitado ? ' disabled' : '';
    const ph = c.placeholder ? ` placeholder="${esc(c.placeholder)}"` : '';
    const ajudaId = c.ajuda ? ` aria-describedby="${id}-a"` : '';
    const comum = `id="${id}" name="${esc(c.nome)}"${req}${dis}${ph}${ajudaId}`;
    const rot = `<label for="${id}">${esc(c.rotulo || c.nome)}${c.obrigatorio ? '<span class="obrig" aria-hidden="true">*</span>' : ''}</label>`;
    const ajuda = c.ajuda ? `<span class="ajuda" id="${id}-a">${esc(c.ajuda)}</span>` : '';
    const erro = `<span class="erro" id="${id}-e" hidden></span>`;
    let campo;
    switch (c.tipo) {
      case 'checkbox':
        return `<div class="campo${larg}" data-campo="${esc(c.nome)}"><label class="check" for="${id}"><input type="checkbox" ${comum}${v ? ' checked' : ''}>${esc(c.rotulo)}</label>${ajuda}${erro}</div>`;
      case 'select': {
        const ops = normOpcoes(c.opcoes);
        const vazioOp = c.vazio !== undefined ? `<option value="">${esc(c.vazio)}</option>` : (c.obrigatorio ? '' : '<option value=""></option>');
        campo = `<select ${comum}>${vazioOp}${ops.map(o => `<option value="${esc(o.valor)}"${String(o.valor) === String(v ?? '') ? ' selected' : ''}>${esc(o.rotulo)}</option>`).join('')}</select>`;
        break;
      }
      case 'textarea':
        campo = `<textarea ${comum}${c.maxlength ? ` maxlength="${c.maxlength}"` : ''} rows="${c.linhas || 3}">${esc(v ?? '')}</textarea>`;
        break;
      case 'money': case 'qtd': case 'number': {
        const pre = c.prefixo ?? (c.tipo === 'money' ? 'R$' : '');
        const suf = c.sufixo ?? (c.tipo === 'qtd' ? (c.unidade || 'kg') : '');
        const input = `<input type="text" inputmode="decimal" autocomplete="off" class="num" ${comum} value="${esc(valorParaInput(c, v))}">`;
        campo = pre || suf
          ? `<div class="com-afixo${pre ? ' tem-pre' : ''}${suf ? ' tem-suf' : ''}">${pre ? `<span class="afixo pre">${esc(pre)}</span>` : ''}${input}${suf ? `<span class="afixo suf">${esc(suf)}</span>` : ''}</div>`
          : input;
        break;
      }
      default: {
        const tipo = { date: 'date', datetime: 'datetime-local', tel: 'tel', email: 'email', password: 'password' }[c.tipo] || 'text';
        const extra = (c.maxlength ? ` maxlength="${c.maxlength}"` : '') + (c.min !== undefined ? ` min="${esc(c.min)}"` : '') + (c.max !== undefined ? ` max="${esc(c.max)}"` : '')
          + (c.autocomplete ? ` autocomplete="${esc(c.autocomplete)}"` : c.tipo === 'tel' ? ' autocomplete="tel" inputmode="tel"' : '');
        campo = `<input type="${tipo}" ${comum}${extra} value="${esc(valorParaInput(c, v))}">`;
      }
    }
    return `<div class="campo${larg}" data-campo="${esc(c.nome)}">${rot}${campo}${ajuda}${erro}</div>`;
  }).join('');
}

function lerUm(raiz, c) {
  const el = raiz.querySelector(`[name="${CSS.escape(c.nome)}"]`);
  if (!el) return { valor: undefined };
  const bruto = el.value;
  switch (c.tipo) {
    case 'checkbox': return { valor: el.checked };
    case 'money': case 'qtd': case 'number': {
      if (!bruto.trim()) return { valor: null };
      const n = paraNumero(bruto);
      if (n === null) return { valor: null, erro: 'Número inválido.' };
      if (c.min !== undefined && n < c.min) return { valor: n, erro: `O mínimo é ${num(c.min, casasDe(c) ?? 0)}.` };
      if (c.max !== undefined && n > c.max) return { valor: n, erro: `O máximo é ${num(c.max, casasDe(c) ?? 0)}.` };
      const casas = casasDe(c);
      return { valor: casas === null ? n : Math.round(n * 10 ** casas) / 10 ** casas };
    }
    case 'select': {
      if (bruto === '') return { valor: null };
      const op = normOpcoes(c.opcoes).find(o => String(o.valor) === bruto);
      return { valor: op ? op.valor : bruto };
    }
    case 'datetime': return { valor: bruto ? new Date(bruto).toISOString() : null };
    default: {
      const t = bruto.trim();
      return { valor: t === '' ? null : t };
    }
  }
}

export function lerCampos(raiz, campos) {
  const valores = {}, erros = {};
  for (const c of campos) {
    const caixa = raiz.querySelector(`[data-campo="${CSS.escape(c.nome)}"]`);
    if (caixa?.hidden) continue;
    const { valor, erro } = lerUm(raiz, c);
    if (valor === undefined) continue;
    valores[c.nome] = valor;
    if (erro) erros[c.nome] = erro;
    else if (c.obrigatorio && (valor === null || valor === '')) erros[c.nome] = 'Preencha este campo.';
  }
  for (const c of campos) {
    if (erros[c.nome] || !c.validar || !(c.nome in valores)) continue;
    const m = c.validar(valores[c.nome], valores);
    if (m) erros[c.nome] = m;
  }
  return { valores, erros };
}

function mostrarErros(raiz, erros) {
  $$('.campo .erro', raiz).forEach(e => { e.hidden = true; e.textContent = ''; });
  $$('[aria-invalid]', raiz).forEach(e => e.removeAttribute('aria-invalid'));
  let primeiro = null;
  for (const [nome, msg] of Object.entries(erros)) {
    const caixa = raiz.querySelector(`[data-campo="${CSS.escape(nome)}"]`);
    if (!caixa) continue;
    const e = $('.erro', caixa); e.textContent = msg; e.hidden = false;
    const inp = caixa.querySelector('input,select,textarea');
    if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-errormessage', e.id); primeiro ??= inp; }
  }
  primeiro?.focus();
  return !primeiro;
}

export function ligarCampos(raiz, campos) {
  const atualizar = () => {
    const temVis = campos.some(c => c.visivel);
    if (!temVis) return;
    const { valores } = lerCampos(raiz, campos.map(c => ({ ...c, obrigatorio: false, validar: null })));
    for (const c of campos) if (c.visivel) {
      const caixa = raiz.querySelector(`[data-campo="${CSS.escape(c.nome)}"]`);
      if (caixa) caixa.hidden = !c.visivel(valores);
    }
  };
  raiz.addEventListener('input', atualizar);
  raiz.addEventListener('change', atualizar);
  // ao sair de um campo numérico, mostra no formato pt-BR (ex.: 12.5 → 12,50)
  raiz.addEventListener('focusout', e => {
    const c = campos.find(x => x.nome === e.target.name && ['money', 'qtd', 'number'].includes(x.tipo));
    if (!c || !e.target.value.trim()) return;
    const n = paraNumero(e.target.value);
    if (n !== null) e.target.value = valorParaInput(c, n);
  });
  atualizar();
}

export function formulario(campos, valores = {}, { titulo = '', sub = '', salvarTexto = 'Salvar', cancelarTexto = 'Cancelar', largura = '', aoSalvar } = {}) {
  const idF = 'frm' + (++idModal);
  const form = h('form', { id: idF, class: 'form-grade', novalidate: true, autocomplete: 'off' });
  form.innerHTML = camposHTML(campos, valores, idF) + '<div class="aviso perigo inteira" data-erro-geral hidden></div>';
  return new Promise(resolve => {
    let resultado = null;
    modal({
      titulo, sub, largura, corpo: form,
      acoes: [{ rotulo: cancelarTexto, valor: null, tipo: 'sec' }, { rotulo: salvarTexto, tipo: 'primario', submit: true, form: idF }],
      aoAbrir: ({ fechar, dlg }) => {
        ligarCampos(form, campos);
        const btn = $('.dlg-acoes .btn:last-child', dlg);
        form.addEventListener('submit', async ev => {
          ev.preventDefault();
          const geral = $('[data-erro-geral]', form); geral.hidden = true;
          const { valores: v, erros } = lerCampos(form, campos);
          if (!mostrarErros(form, erros)) return;
          try {
            if (aoSalvar) {
              const r = await ocupado(btn, () => aoSalvar(v));
              resultado = r !== undefined && r !== null && typeof r === 'object' && !Array.isArray(r) ? { ...v, ...r } : v;
            } else resultado = v;
            fechar(resultado);
          } catch (e) {
            geral.textContent = e.message || String(e); geral.hidden = false;
          }
        });
      }
    }).then(r => resolve(r ?? null));
  });
}

// ============================================================== Tabela
const FORMATOS = { brl, num: v => num(v, 0), pct: v => pct(v, 1), data, dataHora, hora };
export function tabela(colunas, linhas = [], { vazio: msgVazio = 'Nenhum registro.', aoClicar, rodape, classe = '', responsiva = true } = {}) {
  const wrap = h('div', { class: 'tabela-wrap' });
  if (!linhas.length) { wrap.innerHTML = vazio(msgVazio); return wrap; }
  const al = c => (c.alinhar === 'dir' ? 'dir' : c.alinhar === 'centro' ? 'centro' : '');
  const t = h('table', { class: `tab${responsiva ? ' responsiva' : ''} ${classe}` });
  t.innerHTML = `<thead><tr>${colunas.map(c => `<th scope="col" class="${al(c)}">${esc(c.titulo ?? '')}</th>`).join('')}</tr></thead><tbody></tbody>`
    + (rodape ? `<tfoot><tr>${rodape.map((r, i) => `<td class="${al(colunas[i] || {})}" data-rotulo="${esc(colunas[i]?.titulo ?? '')}">${r ?? ''}</td>`).join('')}</tr></tfoot>` : '');
  const tb = $('tbody', t);
  linhas.forEach((l, i) => {
    const tr = document.createElement('tr');
    if (aoClicar) {
      tr.className = 'clicavel'; tr.tabIndex = 0;
      tr.addEventListener('click', e => { if (!e.target.closest('button,a,input,select,label')) aoClicar(l, i, e); });
      tr.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === tr) { e.preventDefault(); aoClicar(l, i, e); } });
    }
    for (const c of colunas) {
      const td = document.createElement('td');
      td.className = [al(c), c.classe, c.principal ? 'principal' : '', !c.titulo && !c.rotulo ? 'sem-rotulo' : ''].filter(Boolean).join(' ');
      td.dataset.rotulo = c.rotulo ?? c.titulo ?? '';
      let v;
      if (c.render) v = c.render(l, i);
      else {
        const bruto = l[c.campo];
        if (c.formato === 'qtd') v = esc(qtd(bruto, l.unidade ?? l.unidade_venda ?? c.unidade ?? 'un'));
        else if (typeof c.formato === 'function') v = esc(c.formato(bruto, l));
        else if (c.formato && FORMATOS[c.formato]) v = esc(FORMATOS[c.formato](bruto));
        else v = esc(bruto ?? '');
      }
      if (v instanceof Node) td.append(v); else td.innerHTML = v ?? '';
      tr.append(td);
    }
    tb.append(tr);
  });
  wrap.append(t);
  return wrap;
}

// ============================================================== Abas
export function abas(el, itens, aoTrocar, { inicial } = {}) {
  const lista = h('div', { class: 'abas', role: 'tablist' });
  let atual = inicial && itens.some(i => i.id === inicial) ? inicial : itens[0]?.id;
  const botoes = itens.map(it => {
    const b = h('button', { type: 'button', role: 'tab', id: `aba-${it.id}`, 'aria-selected': 'false', tabindex: '-1', 'data-aba': it.id });
    b.innerHTML = (it.icone ? ico(it.icone, 'p') : '') + esc(it.rotulo) + (it.cont !== undefined && it.cont !== null ? `<span class="cont">${esc(it.cont)}</span>` : '');
    b.addEventListener('click', () => trocar(it.id, true));
    return b;
  });
  lista.addEventListener('keydown', e => {
    const i = botoes.findIndex(b => b.dataset.aba === atual);
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % botoes.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + botoes.length) % botoes.length;
    else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = botoes.length - 1;
    if (n !== null) { e.preventDefault(); trocar(botoes[n].dataset.aba, true); botoes[n].focus(); }
  });
  lista.append(...botoes);
  el.replaceChildren(lista);
  function trocar(id, doUsuario) {
    atual = id;
    botoes.forEach(b => { const s = b.dataset.aba === id; b.setAttribute('aria-selected', s); b.tabIndex = s ? 0 : -1; if (s && doUsuario) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    aoTrocar?.(id);
  }
  if (atual) trocar(atual, false);
  return { ativa: () => atual, trocar: id => trocar(id, true) };
}
