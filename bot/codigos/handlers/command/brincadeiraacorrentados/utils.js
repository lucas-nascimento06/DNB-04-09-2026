// bot/codigos/handlers/command/brincadeiraacorrentados/utils.js
// Helpers da Brincadeira dos Acorrentados

// reaproveita os helpers do desafio musical
export { extractDigits, getNumeroReal } from '../desafioMusical/utils.js';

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
// "img" é a mídia da mensagem: foto (imageMessage) OU vídeo (videoMessage)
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

// "sexta, 09/12 às 15:30" (horário de Fortaleza)
export function formatarData(data) {
    const d = new Date(data);
    const tz = 'America/Fortaleza';
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: tz }).split('-')[0];
    const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: tz });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    return `${dia}, ${dm} às ${hora}`;
}
