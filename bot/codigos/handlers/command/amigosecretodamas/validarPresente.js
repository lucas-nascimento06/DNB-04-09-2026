// bot/codigos/handlers/command/amigosecretodamas/validarPresente.js
// Regras do #pnatal / #pano: marcar SOMENTE quem tirou + escrever uma mensagem + comando no final.

import { buscarAmigo } from './dados.js';

// desembrulha mensagens temporárias / visualização única / documento com legenda
function conteudo(msg) {
    let m = msg || {};
    for (;;) {
        const interno =
            m.ephemeralMessage?.message ||
            m.viewOnceMessage?.message ||
            m.viewOnceMessageV2?.message ||
            m.documentWithCaptionMessage?.message;
        if (!interno) return m;
        m = interno;
    }
}

// texto (ou legenda) e pessoas marcadas
function lerMensagem(message) {
    const m = conteudo(message.message);
    const parte = m.extendedTextMessage || m.videoMessage || m.imageMessage || m.documentMessage;
    return {
        texto: (m.conversation || parte?.text || parte?.caption || '').trim(),
        marcados: parte?.contextInfo?.mentionedJid || [],
    };
}

const soNumero = (v) => String(v || '').split('@')[0].split(':')[0];

// grupoDados = grupo onde a pessoa se inscreveu
// Retorna { ok: true, texto } ou { ok: false, erro }
export async function validarPresente(message, grupoDados, chave, userId) {
    const comando = chave === 'anonovo' ? '#pano' : '#pnatal';
    const exemplo = `\n\nExemplo: *@pessoa Feliz Natal, com carinho!* ${comando}`;

    const amigo = await buscarAmigo(grupoDados, chave, userId);
    if (!amigo) return { ok: false, erro: '⚠️ Não encontrei o seu sorteio. Avise um ADM.' };

    const { texto, marcados } = lerMensagem(message);

    if (!texto.toLowerCase().endsWith(comando)) {
        return { ok: false, erro: `⚠️ O comando *${comando}* precisa estar no final da mensagem.${exemplo}` };
    }
    if (!marcados.length) {
        return { ok: false, erro: `⚠️ Marque com @ a pessoa que você tirou.${exemplo}` };
    }

    const idsDoAmigo = new Set([amigo.jid, amigo.jidPv, amigo.userId].filter(Boolean).map(soNumero));
    if (!marcados.every((j) => idsDoAmigo.has(soNumero(j)))) {
        return { ok: false, erro: '🚫 Marque somente a pessoa que você tirou. Confira com *#amigo* e envie de novo.' };
    }

    const recado = texto
        .slice(0, -comando.length)
        .replace(/@\d+/g, '')
        .trim();
    if (!recado) {
        return { ok: false, erro: `✍️ Escreva uma mensagem junto com a marcação.${exemplo}` };
    }

    return { ok: true, texto };
}