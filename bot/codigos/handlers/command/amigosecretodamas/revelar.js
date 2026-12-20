// bot/codigos/handlers/command/amigosecretodamas/revelar.js
// #amigo [natal|ano] -> reenvia no PV quem você tirou (depois do seu #tirar)
// enviarAmigoNoPv    -> usado também pelo #tirar

import { resolverEvento, formatarData, tag } from './utils.js';
import { buscarParticipante, buscarAmigo, jaSorteado, obterEvento, garantirTabelas } from './dados.js';

export async function enviarAmigoNoPv(sock, message, from, jid, userId, chave, eu) {
    await garantirTabelas();
    const ev = await obterEvento(chave); // datas do banco (config.js só como reserva)
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    const amigo = await buscarAmigo(from, chave, userId);
    if (!amigo) return reply('⚠️ Não encontrei o seu sorteio. Avise um ADM.');

    const amigoJid = amigo.jid || amigo.jidPv || null;
    const mentions = [amigoJid].filter(Boolean);

    const caption =
        `🎁 *SEU AMIGO SECRETO* 🎁\n` +
        `${ev.emoji} _${ev.nome} • Damas da Night_\n\n` +
        `🤫 Você tirou: *${amigo.nome}*\n` +
        `👤 ${tag(amigoJid, amigo.userId)}\n` +
        (amigo.jidPv ? `📱 wa.me/${amigo.jidPv.split('@')[0]}\n` : '') +
        `\n🎅 Troca dos presentes: *${formatarData(ev.dataTroca)}*\n\n` +
        `🤫✨ *Segredo guardado a sete chaves!*\n` +
        `Não conte pra ninguém e capriche no presente! 🎁❤️`;

    // tenta primeiro o número "real", depois o id do grupo; só envia para ids da própria pessoa
    const destinos = [...new Set([eu.jidPv, eu.jid, jid].filter(Boolean))];

    let enviado = false;
    for (const destino of destinos) {
        try {
            if (amigo.fotoBase64) {
                try {
                    await sock.sendMessage(destino, {
                        image: Buffer.from(amigo.fotoBase64, 'base64'),
                        caption,
                        mentions,
                    });
                } catch (e) {
                    console.error('[amigosecreto] erro ao enviar foto, tentando só texto:', e.message);
                    await sock.sendMessage(destino, { text: caption, mentions });
                }
            } else {
                await sock.sendMessage(destino, { text: caption, mentions });
            }
            enviado = true;
            break;
        } catch (e) {
            console.error(`[amigosecreto] falha ao enviar no PV (${destino}):`, e.message);
        }
    }

    const meuJid = eu.jid || jid;
    if (enviado) {
        return reply(
            `🎅🏻🎄 *SEU AMIGO SECRETO FOI SORTEADO!* 🎁✨\n\n` +
            `${tag(meuJid, userId)}, o Papai Noel já preparou o resultado do seu sorteio! 🤫\n\n` +
            `📩 Confira seu *PV* para descobrir quem é seu amigo secreto!\n\n` +
            `🎄 Ho, ho, ho! Não conte o segredo para ninguém!`,
            [meuJid]
        );
    }
    return reply(
        `⚠️ ${tag(meuJid, userId)}, não consegui te mandar no PV.\n` +
        `Mande um *oi* para o bot no privado e digite *#tirar* de novo.`,
        [meuJid]
    );
}

export async function tratarAmigo(sock, message, from, jid, userId, texto) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);

    await garantirTabelas();
    const ev = await obterEvento(chave);

    const eu = await buscarParticipante(from, chave, userId);
    if (!eu) return reply(`🤔 Você não está inscrito(a) no *${ev.nome}*.`);

    if (!(await jaSorteado(from, chave))) {
        return reply(`⏳ O sorteio do *${ev.nome}* ainda não aconteceu. Quando chegar a data, digite *#tirar*! 🎁`);
    }

    return enviarAmigoNoPv(sock, message, from, jid, userId, chave, eu);
}