// Configuração pública do app. A anon (publishable) key PODE ficar aqui: quem protege os dados é o RLS + o login.
// Se SUPABASE_KEY ficar vazia, a tela de login pede a chave e a guarda em localStorage('va_sb_key').
// NUNCA coloque a service_role key aqui.
export const SUPABASE_URL = 'https://ylfzexgyodrbpljrfiaw.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_8Dg-QzXloSCeugYavY8DYQ_dz3rNzWC';
// Login por nome: quem digita só "ze" entra como "ze@assados.app". No Supabase, crie o usuário com esse e-mail.
export const DOMINIO_USUARIO = 'assados.app';
