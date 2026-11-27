const token = 'import test from 'node:test';
import assert from 'node:assert/strict';

// Simula o comportamento da lógica de tentativas e handoff do api/chat.js
const RETRIES_BEFORE_THIRD_STEP = 2;

function buildHandoffOptions({ userName, intent, question, ticketUrl, whatsappPhone }) {
  const cleanPhone = String(whatsappPhone || '').replace(/\D/g, '');
  const resumo = (intent || question || 'Dúvida no Portal Porto Vale').slice(0, 180);
  const textoWhats = `Olá! Sou ${userName || 'cliente'} e a assistente Val não conseguiu concluir meu atendimento no portal. Assunto: ${resumo}`;

  return {
    ticket: {
      label: 'Abrir ticket',
      url: ticketUrl || '/suporte/ticket',
      summary: resumo,
    },
    whatsapp: cleanPhone
      ? {
          label: 'Chamar no WhatsApp',
          url: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(textoWhats)}`,
          summary: resumo,
        }
      : null,
  };
}

function processModelResult({ failedAttempts, modelOut, userName, question, env = {} }) {
  const answer = String(modelOut.resposta || '').trim();
  const intent = String(modelOut.intencao || '').slice(0, 200);
  const suggestions = Array.isArray(modelOut.sugestoes) ? modelOut.sugestoes.slice(0, 3) : [];
  const sources = Array.isArray(modelOut.fontes) ? modelOut.fontes.slice(0, 5) : [];
  const couldNotResolve = Boolean(modelOut.escalar || !answer);

  if (!couldNotResolve) {
    return {
      reply: answer,
      status: 'answered',
      attempt: null,
      failedAttemptsAfter: 0,
      escalated: false,
      suggestions,
      sources,
      handoff: null,
      canRate: false,
    };
  }

  const nextFailed = failedAttempts + 1;

  if (nextFailed === 1) {
    return {
      reply: 'Não encontrei exatamente o que você precisa na 1ª tentativa. Pode me explicar de outro jeito ou escolher uma das opções abaixo?',
      status: 'clarify',
      attempt: 1,
      failedAttemptsAfter: 1,
      escalated: false,
      suggestions,
      sources,
      handoff: null,
      canRate: false,
    };
  }

  if (nextFailed === RETRIES_BEFORE_THIRD_STEP) {
    return {
      reply: 'Também não consegui localizar na 2ª tentativa. Tente reformular mais uma vez ou escolher um dos tópicos sugeridos antes de irmos para o encaminhamento.',
      status: 'clarify',
      attempt: 2,
      failedAttemptsAfter: 2,
      escalated: false,
      suggestions,
      sources,
      handoff: null,
      canRate: false,
    };
  }

  return {
    reply: 'Após as 2 tentativas sem encontrar a resposta por aqui, chegamos à 3ª etapa: você pode abrir um ticket ou chamar a equipe no WhatsApp — e, se quiser, avaliar este atendimento.',
    status: 'offer_handoff',
    attempt: 3,
    failedAttemptsAfter: 3,
    escalated: true,
    suggestions,
    sources,
    handoff: buildHandoffOptions({
      userName,
      intent,
      question,
      ticketUrl: env.SUPPORT_TICKET_URL,
      whatsappPhone: env.SUPPORT_WHATSAPP_PHONE,
    }),
    canRate: true,
  };
}

test('2 falhas -> 3ª etapa oferece portal/ticket, WhatsApp e avaliação', () => {
  let failedAttempts = 0;
  const env = {
    SUPPORT_TICKET_URL: '/suporte/ticket',
    SUPPORT_WHATSAPP_PHONE: '5512999998888',
  };

  // 1ª falha
  const r1 = processModelResult({
    failedAttempts,
    userName: 'Ana',
    question: 'Como alterar limite do vale transporte?',
    modelOut: { intencao: 'Alterar limite', escalar: true, resposta: '', sugestoes: ['Qual o prazo do vale?'], fontes: [] },
    env,
  });
  failedAttempts = r1.failedAttemptsAfter;
  assert.equal(r1.status, 'clarify');
  assert.equal(r1.attempt, 1);
  assert.equal(r1.handoff, null);
  assert.equal(r1.canRate, false);

  // 2ª falha
  const r2 = processModelResult({
    failedAttempts,
    userName: 'Ana',
    question: 'Mudar valor do benefício',
    modelOut: { intencao: 'Mudar valor', escalar: true, resposta: '', sugestoes: [], fontes: [] },
    env,
  });
  failedAttempts = r2.failedAttemptsAfter;
  assert.equal(r2.status, 'clarify');
  assert.equal(r2.attempt, 2);
  assert.equal(r2.handoff, null);
  assert.equal(r2.canRate, false);

  // 3ª etapa (após a 2ª falha)
  const r3 = processModelResult({
    failedAttempts,
    userName: 'Ana',
    question: 'Preciso falar com alguém sobre isso',
    modelOut: { intencao: 'Suporte humano', escalar: true, resposta: '', sugestoes: [], fontes: [] },
    env,
  });
  assert.equal(r3.status, 'offer_handoff');
  assert.equal(r3.attempt, 3);
  assert.equal(r3.escalated, true);
  assert.equal(r3.canRate, true);
  assert.equal(r3.handoff.ticket.url, '/suporte/ticket');
  assert.ok(r3.handoff.whatsapp.url.startsWith('https://wa.me/5512999998888?text='));
});

test('resposta encontrada na base zera contador de falhas', () => {
  const res = processModelResult({
    failedAttempts: 2,
    userName: 'Ana',
    question: 'Qual o prazo de entrega?',
    modelOut: {
      intencao: 'Prazo de entrega',
      escalar: false,
      resposta: 'O prazo é de até 5 dias úteis conforme a base.',
      sugestoes: [],
      fontes: ['Qual o prazo de entrega?'],
    },
  });

  assert.equal(res.status, 'answered');
  assert.equal(res.attempt, null);
  assert.equal(res.failedAttemptsAfter, 0);
  assert.equal(res.canRate, false);
  assert.deepEqual(res.sources, ['Qual o prazo de entrega?']);
});';

async function testarFluxo() {
  let conversationId = null;

  for (let i = 1; i <= 3; i++) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: `Mensagem de teste tentativa ${i}`,
        ...(conversationId ? { conversationId } : {}),
      }),
    });
    const data = await res.json();
    conversationId = data.conversationId;
    console.log(`Passo ${i}:`, data);
  }
}

testarFluxo();
