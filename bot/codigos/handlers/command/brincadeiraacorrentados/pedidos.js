// bot/codigos/handlers/command/brincadeiraacorrentados/pedidos.js
// #pedido | #np -> pedido para ficar acorrentado(a) | #aceito | #na -> aceita e acorrenta a dupla

import { extractDigits, lerMensagem, formatarData } from './utils.js';
import { CONFIG, GRUPO_MODERACAO } from './config.js';
import { baixarMidia, montarMidia, enviarMidiaComThumb } from './desafio.js';
import {
    buscarParticipante, buscarParticipantePorJidOuId, emDupla,
    limparPedidosExpirados, criarPedido, pedidosRecebidos, removerPedido, formarDupla,
} from './dados.js';
import { atualizarListaFixada } from './listas.js';

// texto do @ tem que ser igual à parte antes do "@" do jid, senão não vira menção
const tag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

const LINHA = '────۶ৎ────≽^• ˕ • ྀི≼⋆ ˚｡⋆୨♡୧⋆ ˚｡⋆';

// texto da declaração sem o comando e sem as marcações (@), para saber se tem texto de verdade
const declaracaoSemComando = (texto) =>
    String(texto || '')
        .replace(/(^|\s)#(pedido|np)(?=\s|$)/gi, ' ')
        .replace(/@\d+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

export async function tratarPedido(sock, message, from, jid, userId, texto, ctx) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    // ---------- FOTO/VÍDEO + TEXTO OBRIGATÓRIOS ----------
    const { img } = lerMensagem(message);

    if (!img) {
        return reply(
            `🚫 *PEDIDO NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* enviar uma *foto ou vídeo* junto com o seu pedido. Pedidos apenas com texto *não são aceitos*.\n\n` +
            `📸 Envie a *foto ou vídeo*, escreva o pedido na descrição, marque a pessoa com *@* e termine com *#pedido*.`
        );
    }

    if (!declaracaoSemComando(texto)) {
        return reply(
            `🚫 *PEDIDO NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ Você enviou a mídia, mas faltou o *texto do pedido*.\n\n` +
            `✍️ Escreva na descrição da foto/vídeo, marque a pessoa com *@* e termine com *#pedido*.`
        );
    }

    await limparPedidosExpirados(from);

    const eu = await buscarParticipante(from, userId);
    if (!eu) return reply('📸 Você ainda não está inscrito(a). Envie uma foto com *#entrar* primeiro.');
    if (await emDupla(from, userId)) return reply('⛓️ Você já está acorrentado(a) com alguém!');

    const marcados = (ctx.mentionedJid || []).filter((j) => j !== jid && extractDigits(j) !== userId);
    if (!marcados.length) return reply('✍️ Marque a pessoa com *@* no seu pedido e termine com *#pedido*.');
    if (marcados.length > 1) return reply('⚠️ Marque apenas *uma* pessoa por pedido.');

    const alvoJid = marcados[0];
    const alvo = await buscarParticipantePorJidOuId(from, alvoJid, extractDigits(alvoJid));
    if (!alvo) return reply('⚠️ Essa pessoa não está participando da brincadeira.', [alvoJid]);
    if (await emDupla(from, alvo.userId)) return reply(`⛓️ *${alvo.nome}* já está acorrentado(a) com outra pessoa.`);

    await criarPedido(from, userId, alvo.userId, texto);

    const alvoMarca = alvo.jid || alvoJid;

    const resposta = await reply(
        `⛓️ *UM PEDIDO CHEGOU!* ⛓️\n` +
        `${LINHA}\n\n` +
        `🔗 ${tag(alvoMarca, alvo.userId)} 🔗\n\n` +
        `*${eu.nome}* quer ficar acorrentado(a) com você durante *${CONFIG.DIAS_ACORRENTADOS} dias* vivendo altas aventuras!\n\n` +
        `*VOCÊ ACEITA?*\n` +
        `╰┈➤ *Digite* \`\`\`#aceito\`\`\` *para dizer SIM!* ⛓️\n\n` +
        `${LINHA}`,
        [alvoMarca]
    );

    // cópia do pedido para a salinha de acompanhamento: registro + mesma foto/vídeo e mesmo texto
    try {
        const buffer = await baixarMidia(message);
        if (buffer) {
            const jidDe = eu.jid || jid;

            const registro =
                `╭━━━ঌ⛓️໒━━━╮\n` +
                `📝 *REGISTRO DE PEDIDO* 📝\n` +
                `╰━━━ঌ⛓️໒━━━╯\n\n` +
                `🔗 *De:* ${tag(jidDe, userId)}\n` +
                `🔗 *Para:* ${tag(alvoMarca, alvo.userId)}\n\n` +
                `${LINHA}\n\n` +
                `💬 *Pedido:*\n`;

            const textoPedido = texto
                .replace(/(^|\s)#(pedido|np)(?=\s|$)/gi, ' ')
                .replace(/[ \t]+\n/g, '\n')
                .trim();

            const mencionados = [...new Set([jidDe, alvoMarca, ...(ctx.mentionedJid || [])].filter(Boolean))];

            await enviarMidiaComThumb(
                sock,
                GRUPO_MODERACAO,
                montarMidia(img, buffer, registro + textoPedido, mencionados)
            );
        } else {
            console.error('[acorrentados] pedido: não consegui baixar a mídia para a moderação');
        }
    } catch (e) {
        console.error('[acorrentados] erro ao enviar pedido para a moderação:', e.message);
    }

    return resposta;
}

export async function tratarAceito(sock, message, from, jid, userId, ctx) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await limparPedidosExpirados(from);

    const eu = await buscarParticipante(from, userId);
    if (!eu) return reply('📸 Você não está inscrito(a) na brincadeira.');
    if (await emDupla(from, userId)) return reply('⛓️ Você já está acorrentado(a) com alguém!');

    const recebidos = await pedidosRecebidos(from, userId); // mais recente primeiro
    if (!recebidos.length) return reply('🤔 Você não tem nenhum pedido pendente.');

    // se respondeu a mensagem de quem pediu, prioriza esse pedido; senão o mais recente
    const citado = ctx.participant ? extractDigits(ctx.participant) : null;
    const pedido = (citado && recebidos.find((p) => p.de === citado)) || recebidos[0];

    if (await emDupla(from, pedido.de)) {
        await removerPedido(pedido.id);
        return reply('⛓️ Essa pessoa já está acorrentada com outra pessoa.');
    }

    const { ok, terminaEm } = await formarDupla(from, pedido.de, userId, CONFIG.DIAS_ACORRENTADOS);
    if (!ok) return reply('⛓️ Não foi possível acorrentar: um dos dois já está em outra dupla.');

    const pA = await buscarParticipante(from, pedido.de);
    const jidEu = eu.jid || jid;
    const mentions = [pA?.jid, jidEu].filter(Boolean);
    const fim = formatarData(terminaEm);

    await reply(
        `⛓️ *NOVOS ACORRENTADOS!* ⛓️\n\n` +
        `${tag(pA?.jid, pedido.de)} + ${tag(jidEu, userId)}\n\n` +
        `Estão acorrentados(as) por *${CONFIG.DIAS_ACORRENTADOS} dias*! Que comecem as aventuras! 🎉\n` +
        `⏳ Termina em: *${fim}*`,
        mentions
    );

    // registro do aceite na salinha de acompanhamento
    try {
        await sock.sendMessage(GRUPO_MODERACAO, {
            text:
                `╭━━━ঌ⛓️໒━━━╮\n` +
                `🎉 *REGISTRO DE PEDIDO ACEITO* 🎉\n` +
                `╰━━━ঌ⛓️໒━━━╯\n\n` +
                `🔗 *Aceitou:* ${tag(jidEu, userId)}\n` +
                `🔗 *Pedido de:* ${tag(pA?.jid, pedido.de)}\n\n` +
                `${LINHA}\n\n` +
                `⛓️ *NOVA DUPLA ACORRENTADA!* ⛓️\n` +
                `*${pA?.nome || pedido.de}* ⛓️ *${eu.nome}*\n` +
                `⏳ Termina em: *${fim}*`,
            mentions,
        });
    } catch (e) {
        console.error('[acorrentados] erro ao enviar registro de aceite para a moderação:', e.message);
    }

    // dupla formada: atualiza a lista fixada (sai dos inscritos, entra nas duplas acorrentadas)
    await atualizarListaFixada(sock, from);
}
