# Vendas de Assados · app

Site do sistema de vendas e gestão de assados, publicado no GitHub Pages:
**https://veritas-supply.github.io/vendas-assados-app/**

Este repositório só contém o site (HTML, CSS e JS, sem build). O banco de dados, as
migrações do Supabase e a documentação ficam no repositório privado `veritas-supply/vendas-assados`,
na pasta `web/`, que é copiada para cá a cada nova versão.

- A chave pública (anon/publishable) do Supabase pode ficar neste código: quem protege os
  dados é o login e o RLS do banco. A chave `service_role` **nunca** deve vir para cá.
- Modo demonstração, sem banco: abra o site com `?demo=1`.
