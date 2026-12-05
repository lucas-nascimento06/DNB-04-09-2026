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

const semAcentoMin = (texto) =>
    String(texto || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

// Todas as formas de pedir a ficha:
// #lasnatal  #las natal  #lnatal  #l natal  #ln  (natal)
// #lasano    #las ano    #lano    #l ano    #lan (ano novo)
// #las  #l   (sem evento: usa o que estiver ativo, ou pergunta)
// Retorna { ok: false } ou { ok: true, chave: 'natal' | 'anonovo' | null }
export function lerComandoFicha(texto) {
    const t = semAcentoMin(texto);

    let m = t.match(/(?:^|\s)#(?:las|l|listaamigosecreto)\s*(natal|anonovo|ano|xmas|reveillon)(?=\s|$)/);
    if (m) return { ok: true, chave: ALIASES_EVENTO[m[1]] };

    m = t.match(/(?:^|\s)#(ln|lan)(?=\s|$)/);
    if (m) return { ok: true, chave: m[1] === 'ln' ? 'natal' : 'anonovo' };

    if (/(?:^|\s)#(?:las|l|listaamigosecreto)(?=\s|$)/.test(t)) return { ok: true, chave: null };

    return { ok: false };
}

// Comando do presente enviado ao amigo secreto:
// #pnatal (natal) | #pano (ano novo) | #presente [natal|ano] (sem evento: usa o ativo, ou pergunta)
// Retorna { ok: false } ou { ok: true, chave: 'natal' | 'anonovo' | null }
export function lerComandoPresente(texto) {
    const t = semAcentoMin(texto);

    const m = t.match(/(?:^|\s)#(pnatal|pano)(?=\s|$)/);
    if (m) return { ok: true, chave: m[1] === 'pnatal' ? 'natal' : 'anonovo' };

    if (/(?:^|\s)#presente(?=\s|$)/.test(t)) return { ok: true, chave: null };

    return { ok: false };
}

// Descobre qual amigo secreto a pessoa quis dizer (natal / anonovo).
// Sem palavra de evento: se só um estiver ativo, usa ele; se os dois estiverem, pede para especificar.
// Retorna { chave } ou { erro }
// Atalhos do sorteio que já trazem o evento (só valem com o # na frente):
// #sortearnatal #tirarnatal #sn  (natal)  |  #sortearano #tirarano #sa  (ano novo)
const ATALHOS_SORTEIO = {
    sortearnatal: 'natal', tirarnatal: 'natal', sn: 'natal',
    sortearano: 'anonovo', sortearanonovo: 'anonovo', tirarano: 'anonovo', sa: 'anonovo',
};

export function resolverEvento(texto) {
    const palavras = semAcentoMin(texto).split(/\s+/);

    for (const bruta of palavras) {
        const p = bruta.replace(/^#/, '');
        const chave = ALIASES_EVENTO[p] || (bruta.startsWith('#') ? ATALHOS_SORTEIO[p] : undefined);
        if (chave && EVENTOS[chave]) {
            if (!EVENTOS[chave].ativo) return { erro: `🚫 O ${EVENTOS[chave].nome} não está ativo.` };
            return { chave };
        }
    }

    const ativos = Object.values(EVENTOS).filter((e) => e.ativo);
    if (ativos.length === 1) return { chave: ativos[0].chave };
    if (ativos.length === 0) return { erro: '🚫 Nenhum amigo secreto está ativo agora.' };

    // exemplos de acordo com o comando usado
    const ehSorteio = /(^|\s)#(tirar|sortear)(\s|$)/.test(semAcentoMin(texto));
    const exemplo = ehSorteio
        ? `Exemplo: *#sortear natal ou #sn ou #sortearnatal*\n*#sortear ano ou #sa ou #sortearano*`
        : `Exemplo: *#insc natal* | *#tirar ano*`;
    return {
        erro: `🎁 Qual amigo secreto? Escreva *natal* ou *ano* junto do comando.\n\n${exemplo}`,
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

// Converte o id do remetente (em grupo costuma ser LID) para o número real (5511...),
// que é o user_id usado na damas_dc_wallets. Retorna { userId, jidPv }.
export async function resolverUsuario(sock, from, message, jid) {
    const soNumero = (v) => String(v || '').split('@')[0].split(':')[0].replace(/\D/g, '');
    const ehPn = (v) => typeof v === 'string' && v.endsWith('@s.whatsapp.net');

    // 1) o próprio jid já é número real
    if (ehPn(jid)) return { userId: soNumero(jid), jidPv: jid };

    // 2) o WhatsApp informou o número junto da mensagem
    const key = message?.key || {};
    for (const c of [key.participantPn, key.participantAlt]) {
        if (ehPn(c)) return { userId: soNumero(c), jidPv: c };
    }

    // 3) procura o participante na lista do grupo (LID -> phoneNumber)
    try {
        const meta = await sock.groupMetadata(from);
        const p = (meta.participants || []).find((x) =>
            [x.id, x.lid, x.jid].filter(Boolean).some((v) => v === jid)
        );
        if (p) {
            const candidatos = [p.phoneNumber, p.jid, p.id].filter(Boolean);
            const pn = candidatos.find(ehPn);
            if (pn) return { userId: soNumero(pn), jidPv: pn };
            const num = candidatos.find((v) => /^\d{10,15}$/.test(soNumero(v)) && !String(v).endsWith('@lid'));
            if (num) return { userId: soNumero(num), jidPv: `${soNumero(num)}@s.whatsapp.net` };
        }
    } catch (e) {
        console.error('[amigosecreto] erro ao resolver número real:', e.message);
    }

    // 4) último recurso: o que veio (provavelmente LID)
    return { userId: soNumero(jid), jidPv: null };
}