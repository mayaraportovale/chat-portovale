export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Chave de API não configurada no servidor.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const userName = typeof body.userName === 'string' ? body.userName.trim() : '';
  const kbContext =
    typeof body.kbContext === 'string' && body.kbContext.trim()
      ? body.kbContext.trim()
      : '(Base de conhecimento não fornecida)';

  if (!message) {
    return res.status(400).json({ error: 'A mensagem é obrigatória.' });
  }

  // Sanitiza o histórico para garantir o formato esperado pela API da Anthropic
  const safeHistory = Array.isArray(body.history)
    ? body.history
        .filter(
          (item) =>
            item &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string' &&
            item.content.trim().length > 0
        )
        .map((item) => ({
          role: item.role,
          content: item.content.trim()
        }))
    : [];

  const systemPrompt = `Você é "Val", assistente virtual inteligente do Portal Porto Vale.
${userName ? `O nome do usuário é "${userName}".` : ''}

GLOSSÁRIO: "GRE" é o DEPARTAMENTO de suporte (não é uma pessoa).

REGRAS:
1. Responda EXCLUSIVAMENTE com base na "BASE DE CONHECIMENTO" abaixo.
2. Se a resposta não estiver na base, responda APENAS a palavra: [ESCALAR]
3. Não invente informações. Formate usando negrito e listas quando necessário.

BASE DE CONHECIMENTO:
${kbContext}`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-3-haiku-20240307',
        max_tokens: 1000,
        system: systemPrompt,
        messages: [...safeHistory, { role: 'user', content: message }]
      })
    });

    const rawText = await response.text();
    let data;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { error: { message: rawText || 'Resposta inválida da API da Anthropic.' } };
    }

    if (!response.ok || data.error) {
      const errMsg = data?.error?.message || `Erro na API (${response.status}).`;
      throw new Error(errMsg);
    }

    const reply = Array.isArray(data.content)
      ? data.content
          .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
          .map((block) => block.text)
          .join('\n')
          .trim()
      : '';

    return res.status(200).json({ reply });
  } catch (error) {
    console.error('Erro no handler /api/chat:', error);
    return res.status(500).json({ error: error?.message || 'Erro interno ao processar a mensagem.' });
  }
}
