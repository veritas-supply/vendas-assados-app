# vendor

Bibliotecas de terceiros copiadas do npm, com versão fixa (sem CDN, para o PWA abrir offline).

| Arquivo | Pacote | Versão | Origem no pacote | Licença |
|---|---|---|---|---|
| `supabase.js` | `@supabase/supabase-js` | 2.121.0 | `dist/umd/supabase.js` (global `supabase`) | MIT |
| `qrcode.js` | `qrcode-generator` | 2.0.4 | `dist/qrcode.js` (global `qrcode`) | MIT |

Para atualizar: `npm pack @supabase/supabase-js@<versão>` e `npm pack qrcode-generator@<versão>`,
copiar os arquivos acima, atualizar esta tabela e trocar `VERSAO` em `web/sw.js`.
