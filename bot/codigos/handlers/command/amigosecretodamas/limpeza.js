// bot/codigos/handlers/command/amigosecretodamas/limpeza.js
// #asreset <natal|ano> confirmar (ADM) -> zera UM amigo secreto (inscritos, sorteio e lista fixada).
// O outro amigo secreto não é mexido. NÃO mexe nos DCs.

import { EVENTOS } from './config.js';
import { ehAdmin, resolverEvento } from './utils.js';
import { listasFixadasDoEvento, limparEvento } from './dados.js';
import { listasMensagensDoEvento, limparMensagensDoEvento } from './mensagemNatal.js';

export async function tratarLimpeza(sock, message, from, jid, userId, texto, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    // trava de segurança: o sorteio não tem volta
    if (!/(^|\s)confirmar(\s|$)/i.test(texto)) {
        return reply(
            `⚠️ Isso apaga *todos os inscritos e o sorteio* do *${ev.nome}*.\n\n` +
            `Para confirmar, digite: *#asreset ${chave === 'anonovo' ? 'ano' : 'natal'} confirmar*`
        );
    }

    try {
        // desafixa e apaga as listas antes de zerar o banco
        const fixadas = [
            ...(await listasFixadasDoEvento(chave)),
            ...(await listasMensagensDoEvento(chave)),
        ];
        for (const { destino, msg_id } of fixadas) {
            const key = { remoteJid: destino, fromMe: true, id: msg_id };
            try { await sock.sendMessage(destino, { pin: key, type: 2 }); } catch { /* ignora */ }
            try { await sock.sendMessage(destino, { delete: key }); } catch { /* ignora */ }
        }

        await limparEvento(chave);
        await limparMensagensDoEvento(chave);

        console.log(`[amigosecreto] RESET ${chave} por ${userId}`);
        return reply(`🧹 Tudo limpo! O *${ev.nome}* ${ev.emoji} está pronto para começar do zero.`);
    } catch (e) {
        console.error('[amigosecreto] erro na limpeza:', e);
        return reply('❌ Erro ao limpar. Tente novamente.');
    }
}