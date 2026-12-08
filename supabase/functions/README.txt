BREVO E SUPABASE AUTH

1. No painel Supabase, abra Authentication > SMTP Settings.
2. Ative Custom SMTP e use os dados SMTP exibidos no painel Brevo.
3. Configure remetente/domínio e valide-o no Brevo.
4. Em Authentication > Email Templates, personalize confirmação e recuperação.
5. Para a função send-email, configure os secrets:
   BREVO_API_KEY
   BREVO_SENDER_EMAIL
   BREVO_SENDER_NAME
   SUPABASE_URL e SUPABASE_ANON_KEY (normalmente disponíveis no ambiente da função).
6. Publique a função pelo fluxo de deploy do Supabase.

A função é para mensagens simples ao próprio usuário autenticado.
Não use para disparo em massa ou mensagens não solicitadas.
