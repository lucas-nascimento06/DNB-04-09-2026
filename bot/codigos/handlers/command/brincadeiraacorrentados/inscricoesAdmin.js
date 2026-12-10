// bot/codigos/handlers/command/brincadeiraacorrentados/inscricoesAdmin.js
// Comandos de ADM para as inscrições:
//   #fecharinscricoes | #fecharins  -> encerra as inscrições (o #entrar passa a ser recusado)
//   #abririnscricoes  | #abririns   -> reabre as inscrições
//   #limparinscritos  | #limparins  -> remove da lista quem está inscrito mas NÃO tem dupla acorrentada ativa
//
// Podem ser digitados no grupo principal ou na salinha de acompanhamento; sempre agem no grupo principal.

import { GRUPO_PRINCIPAL } from './config.js';
import { ehAdmin } from './desafio.js';
import { definirInscricoes, inscricoesAbertas, removerInscritosSemDupla } from './dados.js';
import { atualizarListaFixada } from './listas.js';

const MAX_NOMES_NA_RESPOSTA = 40;

// ===================== #abririnscricoes | #fecharinscricoes =====================
export async function tratarAbrirFecharInscricoes(sock, message, from, jid, userId, ownerNumbers, abrir) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    const jaAbertas = await inscricoesAbertas();

    if (abrir) {
        if (jaAbertas) return reply('🔓 As inscrições já estão *abertas*.');
        await definirInscricoes(true);
        console.log(`[acorrentados] inscrições ABERTAS por ${userId}`);
        return reply(
            `🔓 *INSCRIÇÕES ABERTAS!* 🔓\n\n` +
            `Quem quiser participar já pode se inscrever: foto/vídeo + ficha + *#entrar*. ⛓️\n` +
            `📝 Digite *#ficha* para receber a ficha pronta.`
        );
    }

    if (!jaAbertas) return reply('🔒 As inscrições já estão *encerradas*.');
    await definirInscricoes(false);
    console.log(`[acorrentados] inscrições ENCERRADAS por ${userId}`);
    return reply(
        `🔒 *INSCRIÇÕES ENCERRADAS!* 🔒\n\n` +
        `Não aceitamos mais novas inscrições. Quem já está na lista segue normalmente com pedidos e desafios. ⛓️`
    );
}

// ===================== #limparinscritos =====================
export async function tratarLimparInscritos(sock, message, from, jid, userId, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    const removidos = await removerInscritosSemDupla(GRUPO_PRINCIPAL);
    if (!removidos.length) {
        return reply('✨ Não há inscritos sem dupla. A lista já tem só quem está acorrentado(a).');
    }

    console.log(`[acorrentados] ${removidos.length} inscritos sem dupla removidos por ${userId}`);

    const nomes = removidos.slice(0, MAX_NOMES_NA_RESPOSTA).map((r) => `• ${r.nome}`).join('\n');
    const resto = removidos.length > MAX_NOMES_NA_RESPOSTA
        ? `\n… e mais ${removidos.length - MAX_NOMES_NA_RESPOSTA}.`
        : '';

    // atualiza a lista fixada (principal + salinha) já sem essas pessoas
    await atualizarListaFixada(sock, GRUPO_PRINCIPAL);

    return reply(
        `🧹 *INSCRITOS SEM DUPLA REMOVIDOS!* 🧹\n\n` +
        `Saíram da lista *${removidos.length}* ${removidos.length === 1 ? 'pessoa' : 'pessoas'}:\n${nomes}${resto}\n\n` +
        `📋 A lista fixada será atualizada em instantes e ficam só as duplas acorrentadas. ⛓️`
    );
}