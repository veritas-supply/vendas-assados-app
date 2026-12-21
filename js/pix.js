/* pix.js · Pix estático (BR Code / EMV-MPM) gerado no navegador, sem integração.

   brcode({ chave, nome, cidade, valor, txid }) → string "copia e cola"
     chave:  e-mail, CPF/CNPJ (só dígitos), telefone (+55DDDNÚMERO) ou chave aleatória
     nome:   recebedor; sem acento, maiúsculas, até 25 caracteres
     cidade: sem acento, maiúsculas, até 15 caracteres
     valor:  número (ex.: 45.9) → campo 54 "45.90"; 0/vazio = sem valor (o pagador digita)
     txid:   só [A-Za-z0-9], até 25 caracteres; vazio → "***". Padrão do app: 'V' + número da venda.
   qrSvg(texto, { margem = 2, rotulo = 'QR Code Pix' }) → string <svg> (usa o global `qrcode` de vendor/qrcode.js)
   crc16(texto) → 'ABCD' (CRC16-CCITT-FALSE: polinômio 0x1021, inicial 0xFFFF, hex maiúsculo)
   normalizarChave(chave) → chave no formato aceito pelo Pix
   semAcento(texto) → texto sem diacríticos

   Exemplo:
     const codigo = brcode({ chave: 'pix@exemplo.com', nome: 'Assados do Zé', cidade: 'São Paulo', valor: 45.9, txid: 'V123' });
     el.innerHTML = qrSvg(codigo); */

export function semAcento(t) {
  return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Mantém só caracteres do conjunto permitido pelo BR Code (ASCII imprimível).
const limpo = (t, max) => semAcento(t).replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max).trim();

export function normalizarChave(chave) {
  let c = String(chave ?? '').trim();
  if (!c) return '';
  if (c.includes('@')) return c.toLowerCase();
  if (/^\+/.test(c)) return '+' + c.replace(/\D/g, '');
  if (/^[\d.\-/\s()]+$/.test(c)) {
    const d = c.replace(/\D/g, '');
    if (d.length === 11 || d.length === 14) return d;          // CPF ou CNPJ
    if (d.length === 12 || d.length === 13) return '+' + d;    // 55 + DDD + número
    return d;
  }
  return c.toLowerCase();                                      // chave aleatória (EVP)
}

const campo = (id, valor) => {
  const v = String(valor);
  if (v.length > 99) throw new Error(`Campo ${id} do Pix passou de 99 caracteres.`);
  return id + String(v.length).padStart(2, '0') + v;
};

export function crc16(texto) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function brcode({ chave, nome, cidade, valor, txid } = {}) {
  const k = normalizarChave(chave);
  if (!k) throw new Error('Cadastre a chave Pix em Configurações.');
  const n = limpo(nome, 25) || 'RECEBEDOR';
  const c = limpo(cidade, 15) || 'BRASIL';
  const t = String(txid ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', k);
  let p = campo('00', '01')
    + campo('26', conta)
    + campo('52', '0000')
    + campo('53', '986');
  const v = Number(valor);
  if (Number.isFinite(v) && v > 0) p += campo('54', v.toFixed(2));
  p += campo('58', 'BR') + campo('59', n) + campo('60', c) + campo('62', campo('05', t));
  p += '6304';
  return p + crc16(p);
}

export function qrSvg(texto, { margem = 2, rotulo = 'QR Code Pix' } = {}) {
  if (typeof qrcode !== 'function') throw new Error('Biblioteca de QR Code não carregou.');
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount(), tam = n + margem * 2;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + margem} ${y + margem}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tam} ${tam}" shape-rendering="crispEdges" role="img" aria-label="${rotulo}"><rect width="${tam}" height="${tam}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
