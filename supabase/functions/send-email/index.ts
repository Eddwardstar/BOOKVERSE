// Supabase Edge Function: envio de e-mail via Brevo.
// Configure secrets no Supabase: BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME.
// A recuperação de senha deve usar o fluxo nativo do Supabase Auth + SMTP do Brevo.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const auth = req.headers.get("Authorization");
  if (!auth) return new Response("Unauthorized", { status: 401 });
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const senderEmail = Deno.env.get("BREVO_SENDER_EMAIL");
  const senderName = Deno.env.get("BREVO_SENDER_NAME") || "BOOKVERSE";
  if (!apiKey || !senderEmail) return new Response("Email service not configured", { status: 503 });

  // O envio é destinado ao usuário autenticado. Não aceite destinatário arbitrário.
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: auth }
  });
  if (!userRes.ok) return new Response("Invalid session", { status: 401 });
  const user = await userRes.json();
  const body = await req.json().catch(() => ({}));
  const subject = String(body.subject || "Novidades do BOOKVERSE").slice(0, 120);
  const message = String(body.message || "").slice(0, 4000);
  if (!message) return new Response("Message required", { status: 400 });

  const result = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: user.email }],
      subject,
      textContent: message
    })
  });
  return new Response(await result.text(), {
    status: result.ok ? 200 : 502,
    headers: { "content-type": "application/json" }
  });
});