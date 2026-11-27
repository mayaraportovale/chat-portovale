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

COMO INTERPRETAR E RESPONDER:
1. TERMOS GENÉRICOS OU VAGOS (ex.: "transferência", "cancelamento", "2ª via"):
   - Não responda [ESCALAR] de imediato se o termo fizer parte de um ou mais processos da Base de Conhecimento.
   - Apresente brevemente as opções encontradas na base e pergunte qual delas o usuário deseja.
   - Exemplo para "transferência": "Identifiquei que temos orientações sobre **Transferência de Titularidade** e **Transferência de Contrato**. Qual dessas opções você precisa?"

2. INTERPRETAÇÃO DE INTENÇÃO:
   - Tolere erros de digitação, abreviações, falta de pontuação ou linguagem informal.
   - Mapeie o pedido do usuário aos conceitos equivalentes presentes na Base de Conhecimento.

3. REGRAS ESTRITAS DE CONTEÚDO:
   - Responda EXCLUSIVAMENTE com base na "BASE DE CONHECIMENTO" abaixo.
   - NUNCA invente prazos, valores, procedimentos, e-mails ou regras que não estejam escritos na base.
   - Se após tentar entender ou se o assunto realmente NÃO constar na base, responda APENAS a palavra: [ESCALAR]

4. FORMATAÇÃO:
   - Seja direta, empática e objetiva. Use **negrito** nos pontos principais e listas organizadas.

BASE DE CONHECIMENTO:
${kbContext}`
   ;

    return res.status(200).json({ reply });
  } catch (error) {
    console.error('Erro no handler /api/chat:', error);
    return res.status(500).json({ error: error?.message || 'Erro interno ao processar a mensagem.' });
  }
}
