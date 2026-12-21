/* graficos.js · gráficos em SVG puro, responsivos (viewBox), com dica (tooltip) e cores dos tokens.

   Cores: se a série/fatia não tiver `cor`, usa var(--g1)…var(--g6) na ordem (vinho, âmbar, oliva, terracota,
   ardósia, areia). Para os financeiros use os semânticos: var(--c-receita), var(--c-custo), var(--c-lucro), var(--c-despesa).
   formato: 'brl' (padrão: eixo "R$ 1,2 mil", dica "R$ 1.234,56") | 'num' | 'pct' | 'kg' | 'un'
            | { eixo: v => texto, valor: v => texto }.
   Os gráficos de `el` se redesenham sozinhos quando a largura do elemento muda.

   barras(el, { categorias, series: [{ nome, cor, valores }], altura = 260, formato = 'brl', empilhar = false, legenda = true })
     Barras agrupadas (ou empilhadas). Aceita valores negativos (ex.: lucro).
       barras($('#g'), { categorias: ['01/12','02/12'], series: [
         { nome: 'Receita', cor: 'var(--c-receita)', valores: [1200, 980] },
         { nome: 'Custo',   cor: 'var(--c-custo)',   valores: [600, 510] },
         { nome: 'Lucro',   cor: 'var(--c-lucro)',   valores: [380, 290] } ] });

   linha(el, { categorias, series: [{ nome, cor, valores, area = false }], altura = 240, formato = 'brl', legenda = true })
     Uma ou mais séries; `area: true` pinta embaixo da linha. Valores null deixam um buraco.

   rosca(el, fatias: [{ rotulo, valor, cor }], { formato = 'brl', centro: { valor, rotulo }, legenda = true, tamanho = 180 })
     Rosca com legenda ao lado (rótulo · valor · %). Passar o mouse numa fatia ou na legenda destaca a outra.

   sparkline(valores, { cor = 'var(--g1)', largura = 88, altura = 32, area = true }) → string <svg>
     Para o KPI: kpi({ rotulo, valor, spark: sparkline([3, 5, 4, 8]) }). */

import { brl, brlCurto, num, pct, qtd, esc } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const corPadrao = i => `var(--g${(i % 6) + 1})`;

function formatador(f = 'brl') {
  if (typeof f === 'object') return { eixo: f.eixo || String, valor: f.valor || f.eixo || String };
  switch (f) {
    case 'num': return { eixo: v => num(v), valor: v => num(v, Number.isInteger(v) ? 0 : 2) };
    case 'pct': return { eixo: v => pct(v, 0), valor: v => pct(v, 1) };
    case 'kg': return { eixo: v => num(v, 0) + ' kg', valor: v => qtd(v, 'kg') };
    case 'un': return { eixo: v => num(v), valor: v => qtd(v, 'un') };
    default: return { eixo: brlCurto, valor: brl };
  }
}

// escala "bonita": passos de 1, 2, 2,5 ou 5 × 10^n
function escala(min, max, ticks = 4) {
  if (min === max) { max = max === 0 ? 1 : max * 1.2; min = Math.min(0, min); }
  const bruto = (max - Math.min(min, 0)) / ticks;
  const p10 = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * p10).find(p => p >= bruto) || 10 * p10;
  const hi = Math.ceil(max / passo) * passo;
  // embaixo não arredonda para um passo inteiro: um lucro de -150 não deve reservar espaço até -1.000
  const lo = min >= 0 ? 0 : Math.min(min * 1.12, -passo * 0.15);
  const marcas = [];
  for (let v = Math.ceil(lo / passo) * passo; v <= hi + passo / 1e6; v += passo) marcas.push(Math.round(v * 1e6) / 1e6);
  return { min: lo, max: hi, marcas };
}

// ------------------------------------------------------------ dica (tooltip) compartilhada
let elDica;
function dica() {
  if (!elDica) { elDica = document.createElement('div'); elDica.className = 'dica'; elDica.setAttribute('role', 'tooltip'); document.body.append(elDica); }
  return elDica;
}
function posicionar(x, y) {
  const d = dica(), r = d.getBoundingClientRect();
  let lx = x + 14, ly = y - r.height - 12;
  if (lx + r.width > innerWidth - 8) lx = x - r.width - 14;
  if (ly < 8) ly = y + 18;
  d.style.transform = 'none';
  d.style.left = Math.max(8, lx) + 'px'; d.style.top = ly + 'px';
}
function ligarDica(raiz) {
  if (raiz._dica) return; raiz._dica = true;
  const mostrar = (e) => {
    const alvo = e.target.closest?.('[data-dica]');
    if (!alvo || !raiz.contains(alvo)) return esconder();
    const d = dica();
    if (d._alvo !== alvo) { d.innerHTML = alvo.getAttribute('data-dica'); d._alvo = alvo; }
    d.classList.add('visivel'); posicionar(e.clientX, e.clientY);
  };
  const esconder = () => { if (elDica) { elDica.classList.remove('visivel'); elDica._alvo = null; } };
  raiz.addEventListener('pointermove', mostrar);
  raiz.addEventListener('pointerdown', mostrar);
  raiz.addEventListener('pointerleave', esconder);
  addEventListener('scroll', esconder, { passive: true, capture: true });
}
const linhaDica = (cor, nome, valor) => `<div><i style="background:${cor}"></i>${esc(nome)}<span class="num">${esc(valor)}</span></div>`;

// ------------------------------------------------------------ redesenho ao mudar a largura
const observados = new WeakMap();
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entradas => {
  for (const e of entradas) {
    const reg = observados.get(e.target);
    if (!reg) continue;
    const w = Math.round(e.contentRect.width);
    if (w > 0 && Math.abs(w - reg.w) > 2) { reg.w = w; reg.desenhar(); }
  }
}) : null;
function registrar(el, desenhar) {
  const w = Math.round(el.clientWidth);
  observados.set(el, { w, desenhar });
  ro?.observe(el);
  desenhar();
}
const largura = el => Math.max(260, Math.round(el.clientWidth) || 640);
const svgAbre = (w, hh, extra = '') => `<svg xmlns="${NS}" viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}" style="width:100%;height:auto" ${extra}>`;
const legendaHTML = (series, traco = false) => `<div class="legenda">${series.map((s, i) => `<span><i class="${traco ? 'traco' : ''}" style="background:${s.cor || corPadrao(i)}"></i>${esc(s.nome)}</span>`).join('')}</div>`;
const larguraTexto = t => String(t).length * 6.6 + 4;

function eixoY(esc_, y, w, esq, dir, fmt) {
  return esc_.marcas.map(v => {
    const yy = y(v);
    return `<line class="${v === 0 ? 'eixo-l' : 'grade-l'}" x1="${esq}" x2="${w - dir}" y1="${yy}" y2="${yy}"/><text x="${esq - 8}" y="${yy + 4}" text-anchor="end">${esc(fmt.eixo(v))}</text>`;
  }).join('');
}
function rotulosX(categorias, xCentro, base, banda) {
  const passo = Math.max(1, Math.ceil(40 / Math.max(banda, 1)) * (categorias.some(c => String(c).length > 5) ? 2 : 1));
  return categorias.map((c, i) => i % passo === 0 || i === categorias.length - 1 && categorias.length < 10
    ? `<text x="${xCentro(i)}" y="${base + 18}" text-anchor="middle">${esc(c)}</text>` : '').join('');
}

// ============================================================ barras
export function barras(el, { categorias = [], series = [], altura = 260, formato = 'brl', empilhar = false, legenda = true } = {}) {
  const fmt = formatador(formato);
  el.classList.add('graf', 'barras');
  registrar(el, () => {
    if (!categorias.length || !series.length) { el.innerHTML = '<div class="graf-vazio">Sem dados no período.</div>'; return; }
    const W = largura(el), H = altura;
    let lo = 0, hi = 0;
    categorias.forEach((_, i) => {
      if (empilhar) {
        let pos = 0, neg = 0;
        series.forEach(s => { const v = +s.valores[i] || 0; v >= 0 ? pos += v : neg += v; });
        hi = Math.max(hi, pos); lo = Math.min(lo, neg);
      } else series.forEach(s => { const v = +s.valores[i] || 0; hi = Math.max(hi, v); lo = Math.min(lo, v); });
    });
    const e = escala(lo, hi);
    const esq = Math.max(...e.marcas.map(v => larguraTexto(fmt.eixo(v)))) + 10, dir = 4, topo = 8, base = H - 24;
    const y = v => topo + (e.max - v) / (e.max - e.min) * (base - topo);
    const banda = (W - esq - dir) / categorias.length;
    const nS = empilhar ? 1 : series.length;
    const larg = Math.max(2, Math.min(36, banda * 0.72 / nS));
    const grupo = larg * nS + (nS - 1) * 2;
    const xCentro = i => esq + banda * i + banda / 2;
    let s = svgAbre(W, H, 'role="img" aria-label="Gráfico de barras"') + eixoY(e, y, W, esq, dir, fmt);
    categorias.forEach((c, i) => {
      const linhas = series.map((sr, k) => linhaDica(sr.cor || corPadrao(k), sr.nome, fmt.valor(+sr.valores[i] || 0))).join('');
      s += `<g class="col" data-dica="${esc(`<b>${esc(c)}</b>${linhas}`)}"><rect class="fundo" x="${esq + banda * i}" y="${topo}" width="${banda}" height="${base - topo}"/>`;
      let x0 = xCentro(i) - grupo / 2, pos = 0, neg = 0;
      series.forEach((sr, k) => {
        const v = +sr.valores[i] || 0;
        let ya, yb;
        if (empilhar) { if (v >= 0) { ya = y(pos + v); yb = y(pos); pos += v; } else { ya = y(neg); yb = y(neg + v); neg += v; } }
        else { ya = y(Math.max(v, 0)); yb = y(Math.min(v, 0)); }
        const x = empilhar ? x0 : x0 + k * (larg + 2);
        const hh = Math.max(v === 0 ? 0 : 1.5, yb - ya);
        s += `<rect class="marca" x="${x.toFixed(1)}" y="${ya.toFixed(1)}" width="${larg.toFixed(1)}" height="${hh.toFixed(1)}" rx="${Math.min(3, larg / 4)}" style="fill:${sr.cor || corPadrao(k)}"/>`;
      });
      s += '</g>';
    });
    s += rotulosX(categorias, xCentro, base, banda) + '</svg>';
    el.innerHTML = (legenda && series.length > 1 ? legendaHTML(series) : '') + s;
  });
  ligarDica(el);
}

// ============================================================ linha
export function linha(el, { categorias = [], series = [], altura = 240, formato = 'brl', legenda = true } = {}) {
  const fmt = formatador(formato);
  el.classList.add('graf', 'linhas');
  registrar(el, () => {
    if (!categorias.length || !series.length) { el.innerHTML = '<div class="graf-vazio">Sem dados no período.</div>'; return; }
    const W = largura(el), H = altura;
    const todos = series.flatMap(s => s.valores.filter(v => v !== null && v !== undefined).map(Number));
    const e = escala(Math.min(0, ...todos), Math.max(0, ...todos));
    const esq = Math.max(...e.marcas.map(v => larguraTexto(fmt.eixo(v)))) + 10, dir = 10, topo = 10, base = H - 24;
    const y = v => topo + (e.max - v) / (e.max - e.min) * (base - topo);
    const n = categorias.length, passoX = n > 1 ? (W - esq - dir) / (n - 1) : 0;
    const x = i => n > 1 ? esq + passoX * i : (W + esq) / 2;
    let s = svgAbre(W, H, 'role="img" aria-label="Gráfico de linhas"') + eixoY(e, y, W, esq, dir, fmt);
    series.forEach((sr, k) => {
      const cor = sr.cor || corPadrao(k);
      let d = '', aberto = false, trechos = [], atual = [];
      sr.valores.forEach((v, i) => {
        if (v === null || v === undefined) { aberto = false; if (atual.length) trechos.push(atual); atual = []; return; }
        d += `${aberto ? 'L' : 'M'}${x(i).toFixed(1)} ${y(+v).toFixed(1)}`; aberto = true; atual.push(i);
      });
      if (atual.length) trechos.push(atual);
      if (sr.area) trechos.forEach(t => {
        const a = t.map((i, j) => `${j ? 'L' : 'M'}${x(i).toFixed(1)} ${y(+sr.valores[i]).toFixed(1)}`).join('') + `L${x(t[t.length - 1]).toFixed(1)} ${y(Math.max(0, e.min))}L${x(t[0]).toFixed(1)} ${y(Math.max(0, e.min))}Z`;
        s += `<path d="${a}" style="fill:${cor};fill-opacity:.12"/>`;
      });
      s += `<path d="${d}" style="fill:none;stroke:${cor};stroke-width:2.25;stroke-linejoin:round;stroke-linecap:round"/>`;
      if (n <= 1) s += `<circle cx="${x(0)}" cy="${y(+sr.valores[0] || 0)}" r="4" style="fill:${cor}"/>`;
    });
    const banda = n > 1 ? passoX : W - esq - dir;
    categorias.forEach((c, i) => {
      const linhas = series.map((sr, k) => { const v = sr.valores[i]; return linhaDica(sr.cor || corPadrao(k), sr.nome, v === null || v === undefined ? '—' : fmt.valor(+v)); }).join('');
      const x0 = Math.max(esq, x(i) - banda / 2), x1 = Math.min(W - dir, x(i) + banda / 2);
      s += `<g class="col" data-dica="${esc(`<b>${esc(c)}</b>${linhas}`)}"><rect x="${x0}" y="${topo}" width="${Math.max(1, x1 - x0)}" height="${base - topo}" fill="transparent"/><line class="guia" x1="${x(i)}" x2="${x(i)}" y1="${topo}" y2="${base}"/>`;
      series.forEach((sr, k) => { const v = sr.valores[i]; if (v !== null && v !== undefined) s += `<circle class="ponto" cx="${x(i)}" cy="${y(+v)}" r="4" style="fill:var(--cartao);stroke:${sr.cor || corPadrao(k)};stroke-width:2"/>`; });
      s += '</g>';
    });
    s += rotulosX(categorias, x, base, banda) + '</svg>';
    el.innerHTML = (legenda && series.length > 1 ? legendaHTML(series, true) : '') + s;
  });
  ligarDica(el);
}

// ============================================================ rosca
export function rosca(el, fatias = [], { formato = 'brl', centro = null, legenda = true, tamanho = 180 } = {}) {
  const fmt = formatador(formato);
  const lista = fatias.filter(f => +f.valor > 0);
  const total = lista.reduce((a, f) => a + +f.valor, 0);
  if (!total) { el.innerHTML = '<div class="graf-vazio">Sem dados no período.</div>'; return; }
  const R = 70, esp = 22, C = 2 * Math.PI * R;
  let acum = 0;
  const arcos = lista.map((f, i) => {
    const frac = +f.valor / total, cor = f.cor || corPadrao(i);
    const vao = lista.length > 1 ? Math.min(2, C * frac * 0.3) : 0;
    const comp = Math.max(0.5, C * frac - vao);
    const a = `<circle class="fatia" data-i="${i}" cx="90" cy="90" r="${R}" style="fill:none;stroke:${cor};stroke-width:${esp}" stroke-dasharray="${comp.toFixed(2)} ${(C - comp).toFixed(2)}" stroke-dashoffset="${(-acum).toFixed(2)}" transform="rotate(-90 90 90)" data-dica="${esc(`<b>${esc(f.rotulo)}</b>${linhaDica(cor, pct(frac * 100, 1), fmt.valor(+f.valor))}`)}"/>`;
    acum += C * frac;
    return a;
  }).join('');
  const meio = centro ? `<text class="centro-v" x="90" y="${centro.rotulo ? 92 : 97}" text-anchor="middle">${esc(centro.valor ?? '')}</text>${centro.rotulo ? `<text class="centro-r" x="90" y="112" text-anchor="middle">${esc(centro.rotulo)}</text>` : ''}` : '';
  const svg = `<div class="graf rosca" style="flex-basis:${tamanho}px;width:${tamanho}px">${svgAbre(180, 180, 'role="img" aria-label="Gráfico de rosca"')}<circle cx="90" cy="90" r="${R}" style="fill:none;stroke:var(--apoio);stroke-width:${esp}"/>${arcos}${meio}</svg></div>`;
  const leg = legenda ? `<div class="rosca-leg">${lista.map((f, i) => `<div class="item" data-i="${i}"><span><i style="background:${f.cor || corPadrao(i)}"></i>${esc(f.rotulo)}</span><b>${esc(fmt.valor(+f.valor))}</b><span>${pct(+f.valor / total * 100, 0)}</span></div>`).join('')}</div>` : '';
  el.innerHTML = `<div class="rosca-caixa">${svg}${leg}</div>`;
  const g = el.querySelector('.graf');
  const focar = i => {
    g.classList.toggle('tem-foco', i !== null);
    el.querySelectorAll('.fatia').forEach(c => c.classList.toggle('foco', c.dataset.i === String(i)));
    el.querySelectorAll('.rosca-leg .item').forEach(c => c.classList.toggle('foco', c.dataset.i === String(i)));
  };
  el.addEventListener('pointerover', e => { const t = e.target.closest('[data-i]'); focar(t ? t.dataset.i : null); });
  el.addEventListener('pointerleave', () => focar(null));
  ligarDica(g);
}

// ============================================================ sparkline
export function sparkline(valores = [], { cor = 'var(--g1)', largura: w = 88, altura: hh = 32, area = true } = {}) {
  const v = valores.map(x => +x || 0);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), amp = hi - lo || 1, m = 3;
  const x = i => m + i * (w - 2 * m) / (v.length - 1);
  const y = n => m + (hi - n) / amp * (hh - 2 * m);
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  const a = area ? `<path d="${d}L${x(v.length - 1).toFixed(1)} ${hh}L${x(0)} ${hh}Z" style="fill:${cor};fill-opacity:.12"/>` : '';
  const ult = v.length - 1;
  return `<svg xmlns="${NS}" viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}" aria-hidden="true">${a}<path d="${d}" style="fill:none;stroke:${cor};stroke-width:1.75;stroke-linejoin:round;stroke-linecap:round"/><circle cx="${x(ult).toFixed(1)}" cy="${y(v[ult]).toFixed(1)}" r="2.75" style="fill:${cor}"/></svg>`;
}
