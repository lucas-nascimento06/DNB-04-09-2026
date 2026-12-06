// bot/codigos/handlers/command/brincadeiraacorrentados/inscricao.js
// #entrar | #ne -> inscrição com foto/vídeo + ficha (NOME) + #entrar
// FOTO e NOME são OBRIGATÓRIOS: sem mídia ou sem o nome preenchido, a inscrição não é aceita.

import { CONFIG } from './config.js';
import { obterDCs, baixarFotoBase64, salvarParticipante } from './dados.js';
import { atualizarListaFixada } from './listas.js';

const LIMITE_NOME = 40;
const ACEITAR_VIDEO = true;   // false = só vale FOTO (vídeo é recusado)

// lê a linha "NOME: ..." da legenda. Aceita as letras em negrito unicode da ficha copiada
// (𝗡𝗢𝗠𝗘:), emoji antes do NOME e ":" ou "-" como separador.
function lerNomeDaFicha(texto) {
    const normal = String(texto || '').normalize('NFKD').replace(/\*/g, '');
    const m = normal.match(/^[^\S\n]*(?:\p{Extended_Pictographic}\uFE0F?[^\S\n]*)?nome[^\S\n]*[:：\-][^\S\n]*(.+)$/imu);
    if (!m) return '';
    return m[1]
        .replace(/(^|\s)#\w+/g, ' ')   // tira comandos (#entrar, #ne)
        .replace(/\s+/g, ' ')
        .normalize('NFC')
        .trim()
        .slice(0, LIMITE_NOME);
}

export async function tratarEntrar(sock, message, from, jid, userId, img, texto) {
    const t0 = Date.now();
    const log = (passo) => console.log(`[acorrentados-inscricao] ${userId} | ${passo} | +${Date.now() - t0}ms`);
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    // FOTO (ou vídeo) OBRIGATÓRIA
    const ehVideo = !!img && String(img.mimetype || '').startsWith('video');
    if (!img || (ehVideo && !ACEITAR_VIDEO)) {
        return reply(
            `🚫 *INSCRIÇÃO NÃO REALIZADA!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* enviar uma *${ACEITAR_VIDEO ? 'foto ou vídeo' : 'foto'}* junto com a ficha. Inscrições sem ${ACEITAR_VIDEO ? 'mídia' : 'foto'} *não são aceitas*.\n\n` +
            `📸 Envie a ${ACEITAR_VIDEO ? 'foto ou vídeo' : 'foto'} com a ficha na *descrição* e termine com *#entrar*.\n` +
            `📝 Digite *#ficha* para receber a ficha pronta para copiar.`
        );
    }

    // NOME OBRIGATÓRIO
    const nome = lerNomeDaFicha(texto);
    if (nome.length < 2) {
        return reply(
            `🚫 *INSCRIÇÃO NÃO REALIZADA!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* preencher o *NOME* na ficha. Inscrições sem nome *não são aceitas*.\n\n` +
            `✍️ Exemplo:\n👤 NOME: Emily\n\n` +
            `📝 Digite *#ficha* para receber a ficha pronta e envie a foto novamente. 📸`
        );
    }

    // DCs: só exige o mínimo (sem limite máximo)
    const dcs = await obterDCs(userId);
    log(`DCs = ${dcs}`);
    if (dcs === null) return reply('⚠️ Não consegui verificar seus DCs agora. Avise um ADM.');
    if (dcs < CONFIG.DC_MINIMO) {
        const faltam = CONFIG.DC_MINIMO - dcs;
        return reply(
            `🚨 *INSCRIÇÃO NÃO REALIZADA!* 🚨\n\n` +
            `⚠️ *DCs INSUFICIENTES* ⚠️\n\n` +
            `Para participar da brincadeira você precisa ter pelo menos *${CONFIG.DC_MINIMO} DCs*.\n\n` +
            `💰 Você tem: *${dcs} DCs*\n` +
            `📉 Faltam: *${faltam} DCs*\n\n` +
            `Junte mais DCs e envie a foto novamente. 📸`
        );
    }

    log(`nome da ficha = ${nome}`);

    // foto: baixa e guarda; vídeo: não baixa (pesado demais para o banco)
    const ehFoto = String(img.mimetype || '').startsWith('image');
    const fotoBase64 = ehFoto ? await baixarFotoBase64(message) : null;

    const { novo } = await salvarParticipante(from, { userId, jid, nome, fotoBase64 });
    log(novo ? 'SALVO (novo)' : 'SALVO (atualizado)');

    if (novo) {
        await reply(
            `✅ Inscrição confirmada!\n\n` +
            `👤 Nome: *${nome}*\n\n` +
            `Você foi adicionado(a) na lista dos *acorrentados(a) damas da night* ⛓️. Boa sorte!`
        );
    } else {
        await reply(`ℹ️ Você já está na lista dos *acorrentados(a) damas da night* ⛓️. Seus dados foram atualizados!`);
    }

    // publica e fixa a lista atualizada
    await atualizarListaFixada(sock, from);
}