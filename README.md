# App Guigo

Planilha financeira, contas divididas e agenda — React + Vite + Supabase, publicado no GitHub Pages em `/Financeiro/`.

## Publicar no GitHub Pages (automático)

1. Suba este projeto na branch `main` (inclusive a pasta `.github/`).
2. No GitHub: **Settings → Pages → Build and deployment → Source: “GitHub Actions”**.
3. Pronto: cada push na `main` gera o build e publica. Acompanhe em **Actions**.

O app usa caminhos relativos, então funciona em qualquer nome de repositório (`/Financeiro/`, `/Financeiro2/`…).
Não publique a pasta do código-fonte direto: o navegador não entende `src/main.jsx` sem o build — era isso que deixava a página em branco.

## Atualização do banco (categorias nas Contas)

Rode uma vez no **SQL Editor** do Supabase o arquivo `supabase/categorias.sql`. Sem isso o app funciona normalmente, só não guarda a categoria dos gastos nem categorias criadas pelo grupo.

## Rodando localmente

```bash
npm install
npm run dev       # desenvolvimento
npm run build     # gera dist/
npm run deploy    # build + publica no GitHub Pages
```

Opcional: crie um `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` para não depender dos valores padrão do código.

## Estrutura

```
src/
  App.jsx              shell: login, carregamento, auto-save, navegação, perfil e tema
  index.css            todo o visual (tokens, claro/escuro, celular/tablet/desktop)
  components/
    Login.jsx
    ui.jsx             Sheet (modal), toasts, confirmação, chips, cores, avatares…
  tabs/
    Planilha.jsx       visão Mês (celular) e Ano (tabela)
    Contas.jsx         grupos, saldos, quem deve a quem, acerto
    Eventos.jsx        calendário, agenda, listas, convites (RSVP)
    Graficos.jsx       KPIs, barras mensais, saldo acumulado, ranking
  lib/
    supabase.js        cliente e formato padrão dos dados
    utils.js           dinheiro, datas locais, recorrência, imagens
    split.js           regras de divisão de contas
    periods.js         períodos mensais/quinzenais, cartão, totais por mês
    expenseCats.js     categorias padrão das contas divididas
    theme.js           temas de cor + modo claro/escuro/automático
    hooks.js           toasts, confirmação, long-press, media query
    store.js           contexto do app
```

As preferências pessoais da planilha (quinzenas, saldo anterior, cartões, metas, reservas) ficam em `item_groups.__settings` do próprio usuário — outros usuários não são afetados e nenhuma coluna nova é necessária.

O formato dos dados no Supabase é o mesmo de antes (tabelas `user_data`, `app_users`, `shared_expenses`, `grupos`, `grupo_usuarios`, `app_rsvps`) — nada precisa ser migrado. O tema agora pode ser salvo como `"azul-guigo:dark"`; o valor antigo `"dark"` continua funcionando.

## Segurança (pendências recomendadas)

- As senhas estão em texto puro na tabela `app_users` e o login compara no navegador. O ideal é migrar para o **Supabase Auth** e ativar **RLS** nas tabelas.
- A chave `anon` é pública por natureza; sem RLS, qualquer pessoa com ela consegue ler/escrever as tabelas.
- As imagens dos eventos ficam dentro do JSON do usuário. Se o app voltar a ficar lento, o próximo passo é movê-las para o **Supabase Storage**.
