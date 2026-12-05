// bot/codigos/handlers/command/amigosecretodamas/utils.js
// Helpers do Amigo Secreto Damas da Night

import { randomInt } from 'crypto';
import { EVENTOS, ALIASES_EVENTO } from './config.js';

// reaproveita o helper do desafio musical
export { extractDigits } from '../desafioMusical/utils.js';
import { extractDigits } from '../desafioMusical/utils.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// remove wrappers (efêmera, view once...) da mensagem do Baileys
export function desembrulhar(message) {
    let m = message?.message || {};
    for (let i = 0; i < 5; i++) {
        const inner =
            m.ephemeralMessage?.message ||
            m.viewOnceMessage?.message ||
            m.viewOnceMessageV2?.message ||
            m.documentWithCaptionMessage?.message;
        if (!inner) break;
        m = inner;
    }
    return m;
}

// devolve { img, texto, ctx } (texto = texto normal ou legenda da foto/vídeo)
export function lerMensagem(message, content) {
    const m = desembrulhar(message);
    const img = m.imageMessage || m.videoMessage || null;
    const texto = (
        content ||
        m.conversation ||
        m.extendedTextMessage?.text ||
        img?.caption ||
        ''
    ).trim();
    const ctx = m.extendedTextMessage?.contextInfo || img?.contextInfo || {};
    return { img, texto, ctx };
}

export const temComando = (texto, cmd) => new RegExp(`(^|\\s)#${cmd}(\\s|$)`, 'i').test(texto);

// Descobre qual amigo secreto a pessoa quis dizer (natal / anonovo).
// Sem palavra de evento: se só um estiver ativo, usa ele; se os dois estiverem, pede para especificar.
// Retorna { chave } ou { erro }
export function resolverEvento(texto) {
    const palavras = String(texto || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/\s+/)
        .map((p) => p.replace(/^#/, ''));

    for (const p of palavras) {
        const chave = ALIASES_EVENTO[p];
        if (chave && EVENTOS[chave]) {
            if (!EVENTOS[chave].ativo) return { erro: `🚫 O ${EVENTOS[chave].nome} não está ativo.` };
            return { chave };
        }
    }

    const ativos = Object.values(EVENTOS).filter((e) => e.ativo);
    if (ativos.length === 1) return { chave: ativos[0].chave };
    if (ativos.length === 0) return { erro: '🚫 Nenhum amigo secreto está ativo agora.' };
    return {
        erro:
            `🎁 Qual amigo secreto? Escreva *natal* ou *ano* junto do comando.\n\n` +
            `Exemplo: *#insc natal* | *#tirar ano*`,
    };
}

// "sexta, 09/12 às 15:30" (horário de Fortaleza)
export function formatarData(data) {
    const d = new Date(data);
    const tz = 'America/Fortaleza';
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: tz }).split('-')[0];
    const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: tz });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    return `${dia}, ${dm} às ${hora}`;
}

// "20/12/2026 20:00" (horário de Fortaleza) -> Date | null
export function lerDataHora(texto) {
    const m = String(texto || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const [, d, mo, a, h, mi] = m;
    const p = (n) => String(n).padStart(2, '0');
    const data = new Date(`${a}-${p(mo)}-${p(d)}T${p(h)}:${mi}:00-03:00`);
    return Number.isNaN(data.getTime()) ? null : data;
}

// texto do @ tem que ser igual à parte antes do "@" do jid, senão não vira menção
export const tag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

// embaralhamento justo (Fisher-Yates com crypto)
export function embaralhar(lista) {
    const a = [...lista];
    for (let i = a.length - 1; i > 0; i--) {
        const j = randomInt(0, i + 1);
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ADM = dono do bot (ownerNumbers) OU admin do grupo
export async function ehAdmin(sock, from, jid, userId, ownerNumbers = []) {
    if ((ownerNumbers || []).some((n) => extractDigits(String(n)) === userId)) return true;
    try {
        const meta = await sock.groupMetadata(from);
        const p = (meta.participants || []).find((x) =>
            [x.id, x.lid, x.jid, x.phoneNumber].filter(Boolean).some((v) => v === jid || extractDigits(v) === userId)
        );
        return !!p?.admin;
    } catch (e) {
        console.error('[amigosecreto] erro ao checar admin:', e.message);
        return false;
    }
}