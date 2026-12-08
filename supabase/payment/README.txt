PAGAMENTOS: INTEGRAÇÃO AINDA NÃO ATIVADA

O projeto inclui tabelas para pedidos e desbloqueios, mas não simula uma compra real.
Para ativar pagamentos, será necessário escolher um provedor (por exemplo, Mercado Pago ou Stripe),
criar a conta sob responsabilidade de um adulto responsável e configurar credenciais somente
como secrets no backend.

Fluxo obrigatório:
1. Backend cria preferência/checkout com o provedor.
2. Usuário paga na página segura do provedor.
3. Provedor envia webhook assinado ao backend.
4. Backend valida assinatura, valor, moeda, pedido e status consultando o provedor.
5. Somente então o backend marca purchases.status='paid' e cria library_access.
6. Reembolso/cancelamento revoga o acesso conforme a política da loja.

Nunca libere o livro com base em query string, botão do navegador ou resposta enviada pelo cliente.
Não coloque tokens privados no GitHub ou em config.js.
