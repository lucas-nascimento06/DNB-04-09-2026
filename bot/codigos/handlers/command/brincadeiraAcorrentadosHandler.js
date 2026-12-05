// bot/codigos/handlers/command/brincadeiraAcorrentadosHandler.js
// ⛓️ BRINCADEIRA DOS ACORRENTADOS (ponto de entrada)
// Mesma assinatura do handleBrincadeiraNamoro: (sock, message, content, from, ownerNumbers) -> true/false
// (true = a mensagem foi dos acorrentados e já foi tratada)
//
// Módulos (pasta ./brincadeiraacorrentados/): config, utils, dados, inscricao, pedidos, listas,
// regras, desafio, limpeza, fim, index

import { tratarAcorrentados } from './brincadeiraacorrentados/index.js';
import { extractDigits } from './brincadeiraacorrentados/utils.js';

console.log('[acorrentados] handler carregado');

// cache curto da lista de participantes do grupo (evita chamar groupMetadata a cada comando)
const cacheMeta = new Map(); // from -> { em, participantes }
const VALIDADE_CACHE_MS = 60 * 1000;

async function participantesDoGrupo(sock, from) {
    const c = cacheMeta.get(from);
    if (c && Date.now() - c.em < VALIDADE_CACHE_MS) return c.participantes;
    const meta = await sock.groupMetadata(from);
    const participantes = meta.participants || [];
    cacheMeta.set(from, { em: Date.now(), participantes });
    return participantes;
}

const ehJidDeNumero = (j) => typeof j === 'string' && j.endsWith('@s.whatsapp.net');

// descobre o jid de quem mandou e o userId (= número de telefone real, só dígitos, o mesmo usado nos DCs)
async function identificarAutor(sock, message, from) {
    const key = message.key || {};
    const jid = key.participant || message.participant || key.participantAlt || key.participantPn || null;
    if (!jid) return { jid: null, userId: null };

    // 1) o próprio jid já é um número de telefone
    if (ehJidDeNumero(jid)) return { jid, userId: extractDigits(jid) };

    // 2) o Baileys às vezes entrega o número no campo alternativo
    const alt = [key.participantAlt, key.participantPn].find(ehJidDeNumero);
    if (alt) return { jid, userId: extractDigits(alt) };

    // 3) jid é um LID: procura o número real na lista de participantes do grupo
    try {
        const participantes = await participantesDoGrupo(sock, from);
        const p = participantes.find((x) => [x.id, x.lid, x.jid, x.phoneNumber].filter(Boolean).includes(jid));
        const numero = [p?.phoneNumber, p?.jid, p?.id].find(ehJidDeNumero);
        if (numero) return { jid, userId: extractDigits(numero) };
    } catch (e) {
        console.error('[acorrentados] erro ao identificar o número do autor:', e.message);
    }

    // 4) último recurso: dígitos do próprio jid
    return { jid, userId: extractDigits(jid) };
}

export async function handleBrincadeiraAcorrentados(sock, message, content, from, ownerNumbers = []) {
    try {
        if (!String(from).endsWith('@g.us')) return false;
        if (message.key?.fromMe) return false;

        // só vale a pena identificar o autor se a mensagem tiver um comando (#)
        const m = message.message || {};
        const texto =
            content ||
            m.conversation ||
            m.extendedTextMessage?.text ||
            m.imageMessage?.caption ||
            m.videoMessage?.caption ||
            '';
        if (!String(texto).includes('#')) return false;

        const { jid, userId } = await identificarAutor(sock, message, from);
        if (!jid || !userId) return false;

        return await tratarAcorrentados(sock, message, from, jid, userId, content, ownerNumbers);
    } catch (e) {
        console.error('[acorrentados] erro no handler:', e);
        return false;
    }
}
