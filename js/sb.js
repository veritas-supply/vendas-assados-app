/* Cliente Supabase e helpers.

   import { sb, rpc, q, conectar, chaveSalva, modoDemo } from './sb.js';

   - `sb`: o cliente (supabase-js v2, global `supabase` do vendor/supabase.js) ou, no modo demo, o mock de js/demo.js.
     É um `export let`: a referência importada se atualiza depois de `conectar()` (live binding de ES modules).
   - `await conectar(chave?)` → cria o cliente. Ordem da chave: argumento › SUPABASE_KEY (config.js) › localStorage('va_sb_key').
     Devolve o cliente, ou null se não houver chave. No modo demo (localStorage.va_demo === '1') carrega js/demo.js.
   - `await rpc(nome, args)` → `data` da função; lança Error com a mensagem do banco (raise exception) em português.
       const r = await rpc('registrar_venda', { p: { itens, pagamentos } });   // { venda_id, total, status }
   - `q(tabela)` → o mesmo query builder de `sb.from(tabela)`, mas o `await` devolve só `data` e lança Error se der erro.
       const lista = await q('produtos').select('*').eq('ativo', true).order('ordem');
       const [novo] = await q('categorias').insert({ tipo: 'produto', nome: 'Assados' }).select();
       await q('categorias').update({ ativo: false }).eq('id', 3);
       await q('categorias').delete().eq('id', 3);
     Para `count`, use `sb.from(...)` direto (o q devolve só `data`).
   - `mensagemErro(e)` → texto amigável para qualquer erro (rede, auth, banco).
   - `chaveSalva()` → a chave em uso (config ou localStorage) ou ''.
   - `modoDemo()` → true se o modo demo estiver ativo. */
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export let sb = null;

export const modoDemo = () => localStorage.getItem('va_demo') === '1';
export const chaveSalva = () => SUPABASE_KEY || localStorage.getItem('va_sb_key') || '';

export async function conectar(chave) {
  if (modoDemo()) {
    const { criarDemo } = await import('./demo.js');
    sb = criarDemo();
    return sb;
  }
  if (chave) localStorage.setItem('va_sb_key', chave.trim());
  const k = chave?.trim() || chaveSalva();
  if (!k) return (sb = null);
  if (!window.supabase?.createClient) throw new Error('Biblioteca do Supabase não carregou. Verifique a conexão e recarregue.');
  sb = window.supabase.createClient(SUPABASE_URL, k, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'va_auth' }
  });
  return sb;
}

const TRADUCOES = [
  [/invalid login credentials/i, 'Usuário ou senha incorretos.'],
  [/email not confirmed/i, 'E-mail ainda não confirmado.'],
  [/failed to fetch|networkerror|load failed|network request failed/i, 'Sem conexão com a internet. Tente de novo.'],
  [/jwt expired|invalid jwt|refresh token/i, 'Sua sessão expirou. Entre de novo.'],
  [/invalid api key|no api key/i, 'Chave pública (anon) do Supabase inválida.'],
  [/duplicate key value.*unique/i, 'Já existe um registro com esse nome.'],
  [/violates foreign key constraint/i, 'Não dá para excluir: este registro está em uso em outro lugar. Desative-o.'],
  [/permission denied|row-level security/i, 'Sem permissão para essa operação.'],
  [/could not find the function/i, 'Função não encontrada no banco. Confira se as migrações foram aplicadas.']
];

export function mensagemErro(e) {
  const msg = (e && (e.message || e.error_description || e.msg)) || String(e || 'Erro desconhecido');
  for (const [re, texto] of TRADUCOES) if (re.test(msg)) return texto;
  return msg;
}

function erroDe(err) {
  const e = new Error(mensagemErro(err));
  e.codigo = err?.code;
  e.detalhe = err?.details || err?.hint || null;
  e.original = err;
  return e;
}

export async function rpc(nome, args) {
  if (!sb) throw new Error('Não conectado.');
  let r;
  try { r = await sb.rpc(nome, args); } catch (e) { throw erroDe(e); }
  if (r.error) throw erroDe(r.error);
  return r.data;
}

/* Embrulha o query builder: todo método que devolve outro builder continua embrulhado; o `then` devolve data ou lança. */
function embrulhar(b) {
  return new Proxy(b, {
    get(alvo, prop) {
      if (prop === 'then') {
        return (ok, falha) => Promise.resolve(alvo)
          .then(r => { if (r.error) throw erroDe(r.error); return r.data; }, e => { throw erroDe(e); })
          .then(ok, falha);
      }
      const v = alvo[prop];
      if (typeof v !== 'function') return v;
      return (...args) => {
        const r = v.apply(alvo, args);
        return r && typeof r === 'object' && typeof r.then === 'function' ? embrulhar(r) : r;
      };
    }
  });
}

export function q(tabela) {
  if (!sb) throw new Error('Não conectado.');
  return embrulhar(sb.from(tabela));
}
