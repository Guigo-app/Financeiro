# App Guigo

Planilha financeira, contas divididas e agenda — React + Vite + Supabase, publicado no GitHub Pages em `/Financeiro/`.

## Rodando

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
    theme.js           temas de cor + modo claro/escuro/automático
    hooks.js           toasts, confirmação, long-press, media query
    store.js           contexto do app
```

O formato dos dados no Supabase é o mesmo de antes (tabelas `user_data`, `app_users`, `shared_expenses`, `grupos`, `grupo_usuarios`, `app_rsvps`) — nada precisa ser migrado. O tema agora pode ser salvo como `"azul-guigo:dark"`; o valor antigo `"dark"` continua funcionando.

## Segurança (pendências recomendadas)

- As senhas estão em texto puro na tabela `app_users` e o login compara no navegador. O ideal é migrar para o **Supabase Auth** e ativar **RLS** nas tabelas.
- A chave `anon` é pública por natureza; sem RLS, qualquer pessoa com ela consegue ler/escrever as tabelas.
