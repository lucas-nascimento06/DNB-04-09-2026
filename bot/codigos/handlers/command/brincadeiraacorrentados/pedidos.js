// bot/codigos/handlers/command/brincadeiraacorrentados/pedidos.js
// #pedido | #np -> pedido para ficar acorrentado(a) | #aceito | #na -> aceita e acorrenta a dupla
// #pedido e #aceito: FOTO/VÍDEO + TEXTO são OBRIGATÓRIOS.

import { extractDigits, lerMensagem } from './utils.js';
import { CONFIG, GRUPO_MODERACAO } from './config.js';
import { baixarMidia, montarMidia, enviarMidiaComThumb } from './desafio.js';
import {
    buscarParticipante, buscarParticipantePorJidOuId, emDupla,
    limparPedidosExpirados, criarPedido, pedidosRecebidos, removerPedido, formarDupla,
} from './dados.js';
import { atualizarListaFixada } from './listas.js';

// texto do @ tem que ser igual à parte antes do "@" do jid, senão não vira menção
const tag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

// linha decorativa de todas as mensagens da brincadeira (pedido, aceite e registros)
const LINHA_PEDIDO = '────🔒────≽^• ˕ • ྀི≼⋆ ˚｡⋆୨🔑୧⋆ ˚｡⋆';

// "sexta-feira, 11/12 às 13:58" (horário de Fortaleza)
function formatarTermino(data) {
    const d = new Date(data);
    const tz = 'America/Fortaleza';
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: tz });
    const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: tz });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    return `${dia}, ${dm} às ${hora}`;
}

// texto da declaração sem o comando e sem as marcações (@), para saber se tem texto de verdade
const declaracaoSemComando = (texto) =>
    String(texto || '')
        .replace(/(^|\s)#(pedido|np)(?=\s|$)/gi, ' ')
        .replace(/@\d+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

// texto do aceite sem o comando e sem as marcações (@), para saber se tem texto de verdade
const aceiteSemComando = (texto) =>
    String(texto || '')
        .replace(/(^|\s)#(aceito|na)(?=\s|$)/gi, ' ')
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
        `╭━━━ 🔒 ⫘⫘⫘ 🔑 ━━━╮\n` +
        `⛓️🔐 *UM PEDIDO CHEGOU!* 🔐⛓️\n` +
        `╰━━━ 🔑 ⫘⫘⫘ 🔒 ━━━╯\n\n` +
        `${LINHA_PEDIDO}\n\n` +
        `🔗 *${tag(alvoMarca, alvo.userId)}* 🔗\n\n` +
        `⚡ *${eu.nome}* quer ficar acorrentado(a) com você durante *${CONFIG.DIAS_ACORRENTADOS} DIAS* de muita diversão e aventuras!\n\n` +
        `${LINHA_PEDIDO}\n\n` +
        `╭━━━ ⫘⫘⫘ 🔒 ⫘⫘⫘ ━━━╮\n` +
        `      *VOCÊ ACEITA?*\n` +
        `╰━━━ ⫘⫘⫘ 🔑 ⫘⫘⫘ ━━━╯\n\n` +
        `🔑 Envie uma *foto ou vídeo* com um textinho e *#aceito* para aceitar!`,
        [alvoMarca]
    );

    // cópia do pedido para a salinha de acompanhamento: registro + mesma foto/vídeo e mesmo texto
    try {
        const buffer = await baixarMidia(message);
        if (buffer) {
            const jidDe = eu.jid || jid;

            const registro =
                `╭━━━ 🔒 ⫘⫘⫘ 🔑 ━━━╮\n` +
                `📝 *REGISTRO DE PEDIDO* 📝\n` +
                `╰━━━ 🔑 ⫘⫘⫘ 🔒 ━━━╯\n\n` +
                `🔗 *De:* ${tag(jidDe, userId)}\n` +
                `🔗 *Para:* ${tag(alvoMarca, alvo.userId)}\n\n` +
                `${LINHA_PEDIDO}\n\n` +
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

// lê a legenda/texto direto da mensagem (usado quando o index.js não passa o texto)
function textoDaMensagem(message) {
    const m = message?.message || {};
    return (
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.extendedTextMessage?.text ||
        m.conversation ||
        ''
    );
}

// Aceita as DUAS formas de chamada, então o index.js funciona sem mudar:
//   nova:   tratarAceito(sock, message, from, jid, userId, texto, ctx)
//   antiga: tratarAceito(sock, message, from, jid, userId, ctx)
export async function tratarAceito(sock, message, from, jid, userId, arg6, arg7) {
    const chamadaNova = typeof arg6 === 'string';
    const texto = chamadaNova ? arg6 : textoDaMensagem(message);
    const ctx = (chamadaNova ? arg7 : arg6) || {};

    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await limparPedidosExpirados(from);

    // quem não participa ou já está em dupla recebe esse aviso primeiro (não faz sentido cobrar mídia)
    const eu = await buscarParticipante(from, userId);
    if (!eu) return reply('📸 Você não está inscrito(a) na brincadeira.');

    const duplaAtual = await emDupla(from, userId);
    if (duplaAtual) {
        const parceiroId = duplaAtual.user_a === userId ? duplaAtual.user_b : duplaAtual.user_a;
        const parceiro = await buscarParticipante(from, parceiroId);
        const parceiroJid = parceiro?.jid || `${parceiroId}@s.whatsapp.net`;
        return reply(
            `⛓️ *VOCÊ JÁ ESTÁ ACORRENTADO(A)!* ⛓️\n\n` +
            `🔗 Sua corrente é com *${tag(parceiroJid, parceiroId)}* 🔗\n\n` +
            `⏳ *TÉRMINO:* ${formatarTermino(duplaAtual.termina_em)}\n\n` +
            `${LINHA_PEDIDO}`,
            [parceiroJid]
        );
    }

    // ---------- FOTO/VÍDEO + TEXTO OBRIGATÓRIOS ----------
    const { img } = lerMensagem(message);

    if (!img) {
        return reply(
            `🚫 *ACEITE NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* enviar uma *foto ou vídeo* junto com o seu aceite. Aceites apenas com texto *não são aceitos*.\n\n` +
            `📸 Envie a *foto ou vídeo*, escreva um textinho na descrição e termine com *#aceito*.`
        );
    }

    if (!aceiteSemComando(texto)) {
        return reply(
            `🚫 *ACEITE NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ Você enviou a mídia, mas faltou o *textinho*.\n\n` +
            `✍️ Escreva na descrição da foto/vídeo e termine com *#aceito*.\n` +
            `💬 Exemplo: _"Aceito sim, bora viver essa aventura! #aceito"_`
        );
    }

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
    const fim = formatarTermino(terminaEm);

    await reply(
        `╭━━━ 🔒 ⫘⫘⫘ 🔑 ━━━╮\n` +
        `⛓️ *NOVOS ACORRENTADOS!* ⛓️\n` +
        `╰━━━ 🔑 ⫘⫘⫘ 🔒 ━━━╯\n\n` +
        `🔗 *${tag(pA?.jid, pedido.de)}* + *${tag(jidEu, userId)}* 🔗\n\n` +
        `⚡ A conexão foi confirmada! Agora são *${CONFIG.DIAS_ACORRENTADOS} DIAS* acorrentados, com muita diversão, desafios e aventuras! 🎉\n\n` +
        `⏳ *TÉRMINO:* ${fim}\n\n` +
        `${LINHA_PEDIDO}`,
        mentions
    );

    // registro do aceite na salinha de acompanhamento
    try {
        await sock.sendMessage(GRUPO_MODERACAO, {
            text:
                `╭━━━ 🔒 ⫘⫘⫘ 🔑 ━━━╮\n` +
                `🎉 *REGISTRO DE PEDIDO ACEITO* 🎉\n` +
                `╰━━━ 🔑 ⫘⫘⫘ 🔒 ━━━╯\n\n` +
                `🔗 *ACEITOU:* ${tag(jidEu, userId)}\n` +
                `🔗 *PEDIDO DE:* ${tag(pA?.jid, pedido.de)}\n\n` +
                `${LINHA_PEDIDO}\n\n` +
                `⛓️ *NOVA DUPLA ACORRENTADA!* ⛓️\n\n` +
                `⚡ ${tag(pA?.jid, pedido.de)} ⛓️ ${tag(jidEu, userId)} ⚡\n\n` +
                `⏳ *TERMINA EM:* ${fim}\n\n` +
                `🔐 *${CONFIG.DIAS_ACORRENTADOS} DIAS DE AVENTURAS COMEÇAM AGORA!* 🔐`,
            mentions,
        });
    } catch (e) {
        console.error('[acorrentados] erro ao enviar registro de aceite para a moderação:', e.message);
    }

    // dupla formada: atualiza a lista fixada (sai dos inscritos, entra nas duplas acorrentadas)
    await atualizarListaFixada(sock, from);
}