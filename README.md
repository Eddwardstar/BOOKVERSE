# BOOKVERSE | Pacote completo inicial

Site responsivo com identidade roxo-escuro e dourado, partículas, busca Google Books,
cadastro/login Supabase, recuperação de senha, biblioteca pessoal e leitor BOTH
(rolagem contínua e modo páginas) para textos autorizados.

## Arquivos

- `index.html`, `style.css`, `app.js`: interface e funcionalidades do navegador.
- `config.js`: URL e chave pública do Supabase.
- `supabase/schema.sql`: tabelas e políticas de segurança.
- `supabase/functions/send-email/index.ts`: envio autenticado via Brevo.
- `supabase/payment/README.txt`: arquitetura necessária para pagamentos seguros.
- `assets/favicon.svg`: ícone.

## 1. Configurar Supabase

1. Crie um projeto Supabase.
2. Abra SQL Editor > New query.
3. Cole e execute `supabase/schema.sql`.
4. Em Project Settings > API, copie Project URL e a chave publishable (ou anon).
5. Cole os valores em `config.js`.
6. Em Authentication > URL Configuration, configure Site URL e Redirect URLs para o endereço publicado.

Nunca use `service_role` no navegador ou no GitHub.

## 2. Publicar pelo GitHub Pages

Envie todos os arquivos mantendo as pastas. Ative Settings > Pages > Deploy from a branch
e selecione a branch principal e a pasta raiz. O site usa arquivos estáticos, sem instalação.

## 3. Google Books

A busca do catálogo usa a API Google Books. Ela mostra metadados e links de edições.
Ela NÃO concede direitos de distribuição do texto integral.

## 4. Adicionar livros completos autorizados

O SQL prepara a tabela `books`. Para cada texto integral, confirme que ele é de domínio
público ou que existe licença/autorização de distribuição. Cadastre o livro no painel
administrativo/SQL com:
- `rights_status='public_domain'` ou `'licensed'`
- `published=true`
- `content_text` com o texto autorizado
- `is_free=true` para acesso gratuito.

A tabela `books` não expõe `content_text` publicamente. A view `library_books` só mostra
o texto de livros que já tenham uma linha correspondente em `library_access`.
A concessão de acesso deve ser feita por administrador/backend confiável.

## 5. BOOKVERSE FRIENDS

Depois que Débora e Hadassah criarem suas contas, copie os UUIDs delas em
Authentication > Users. Em seguida, execute uma inserção administrativa para cada uma:

```sql
insert into public.friend_access(user_id, friend_label, active)
values ('UUID_DA_CONTA', 'Débora', true)
on conflict (user_id) do update set friend_label=excluded.friend_label, active=true;
```

Para liberar livros gratuitos a essas contas, o backend/admin deve criar linhas em
`library_access` com `access_type='friend'`. Não conceda isso por código público do navegador.
O cadastro de amigos ainda requer os UUIDs reais das contas.

## 6. E-mails e recuperação

A recuperação de senha usa `resetPasswordForEmail` do Supabase Auth. Para confirmação e
recuperação personalizadas, configure o SMTP do Brevo em Authentication > SMTP Settings
e personalize os modelos em Authentication > Email Templates.
A Edge Function `send-email` é opcional para mensagens simples ao próprio usuário.

## 7. Pagamentos

O checkout real NÃO está ativado neste pacote. Consulte `supabase/payment/README.txt`.
A integração depende do provedor escolhido e de webhook validado no servidor. Como envolve
conta financeira e contratos, configure com um responsável adulto.

## 8. Limites e estado do pacote

- Supabase Auth: implementado no frontend, depende de configurar projeto e URLs.
- Google Books: busca de metadados implementada.
- Biblioteca e leitor BOTH: implementados para livros autorizados já cadastrados e liberados.
- Friends: tabelas e procedimento de configuração preparados; concessão é administrativa.
- Brevo: função e instruções incluídas; SMTP deve ser configurado no Supabase.
- Pagamentos: arquitetura documentada, integração real pendente do provedor e credenciais.

Não envie livros protegidos por direitos autorais sem autorização. Não coloque segredos no
repositório público.
