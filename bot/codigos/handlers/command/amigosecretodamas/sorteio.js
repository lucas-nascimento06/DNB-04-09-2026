// bot/codigos/handlers/command/amigosecretodamas/sorteio.js
// #tirar | #sortear [natal|ano] -> ADM ou membro faz o SEU sorteio, só depois da data do banco
//    e só até o "sorteioAte" do config.js.
// #asdata <natal|ano> dd/mm/aaaa hh:mm -> (ADM) define a data em que o sorteio libera.

import { CONFIG, EVENTOS } from './config.js';
import { resolverEvento, ehAdmin, sleep, formatarData, lerDataHora, tag } from './utils.js';
import {
    buscarParticipante, listarParticipantes, jaSorteado, realizarSorteio,
    obterDataSorteio, salvarDataSorteio, jaTirou, marcarTirou,
} from './dados.js';
import { atualizarListaFixada } from './listas.js';
import { atualizarListaPresentes } from './presentes.js';
import { enviarAmigoNoPv } from './revelar.js';

const emAndamento = new Set(); // uma pessoa não dispara dois #tirar ao mesmo tempo

export async function tratarSorteio(sock, message, from, jid, userId, texto) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    // ---------- DATA DE LIBERAÇÃO ----------
    const data = await obterDataSorteio(chave);
    if (!data) {
        return reply(`⏳ A data do sorteio do *${ev.nome}* ainda não foi definida. Aguarde a data do sorteio! 🎁`);
    }
    if (Date.now() < data.getTime()) {
        return reply(
            `⏳ Calma! O sorteio do *${ev.nome}* só libera em *${formatarData(data)}*.\n` +
            `Aguarde a data do sorteio! 🎁`
        );
    }

    // ---------- PRAZO FINAL DO #tirar ----------
    if (ev.sorteioAte && Date.now() > new Date(ev.sorteioAte).getTime()) {
        return reply(
            `⌛ O prazo do *#tirar* do *${ev.nome}* terminou em *${formatarData(ev.sorteioAte)}*.\n` +
            `Se você já tirou, use *#amigo ${chave === 'anonovo' ? 'ano' : 'natal'}* para rever no PV.`
        );
    }

    // ---------- INSCRITA? ----------
    const eu = await buscarParticipante(from, chave, userId);
    if (!eu) return reply(`🤔 Você não está inscrito(a) no *${ev.nome}*.`);

    const trava = `${from}:${chave}:${userId}`;
    if (emAndamento.has(trava)) return reply('⏳ Já estou sorteando o seu, aguarde!');
    emAndamento.add(trava);

    try {
        // ---------- JÁ TIROU? (não repete o suspense) ----------
        if (await jaTirou(from, chave, userId)) {
            return await reply('✅ Você já tirou seu amigo secreto! Use #amigo para receber de novo no privado.');
        }

        // ---------- GERA O SORTEIO (só na primeira pessoa que usar) ----------
        let primeiraVez = false;
        if (!(await jaSorteado(from, chave))) {
            const participantes = await listarParticipantes(from, chave);
            if (participantes.length < CONFIG.MIN_PARTICIPANTES) {
                return reply(
                    `🚫 Preciso de pelo menos *${CONFIG.MIN_PARTICIPANTES} inscritos* para sortear.\n` +
                    `👥 Inscritos agora: *${participantes.length}*`
                );
            }
            const r = await realizarSorteio(from, chave);
            if (!r.ok && r.motivo === 'poucos') {
                return reply(`🚫 Preciso de pelo menos *${CONFIG.MIN_PARTICIPANTES} inscritos* para sortear.`);
            }
            primeiraVez = r.ok; // 'ja' = outra pessoa gerou no mesmo instante, segue normal
        }

        // ---------- TEXTINHOS ----------
        const meuJid = eu.jid || jid;
        await sock.sendMessage(from, {
            text: `🎁 ${tag(meuJid, userId)} está tirando o amigo secreto... 🥁`,
            mentions: [meuJid],
        });
        await sleep(CONFIG.PAUSA_SUSPENSE_MS);
        await sock.sendMessage(from, { text: `🔮 Quase lá... segura o coração! 💓` });
        await sleep(CONFIG.PAUSA_SUSPENSE_MS);

        // ---------- RESULTADO NO PV ----------
        await enviarAmigoNoPv(sock, message, from, jid, userId, chave, eu);
        await marcarTirou(from, chave, userId);

        if (primeiraVez) {
            console.log(`[amigosecreto] sorteio ${chave} gerado por ${userId}`);
            await atualizarListaFixada(sock, from, chave);    // lista de inscritos passa a mostrar "sorteio liberado"
            await atualizarListaPresentes(sock, from, chave); // lista de presentes (todos pendentes) no check-in
        }
    } finally {
        emAndamento.delete(trava);
    }
}

export async function tratarData(sock, message, from, jid, userId, texto, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode definir a data do sorteio.');
    }
    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    const data = lerDataHora(texto);
    if (!data) {
        return reply(
            `📅 Use: *#asdata ${chave === 'anonovo' ? 'ano' : 'natal'} 21/12/2026 00:00*\n(horário de Fortaleza)`
        );
    }
    if (await jaSorteado(from, chave)) {
        return reply(`🔒 O sorteio do *${ev.nome}* já foi gerado, a data não muda mais.`);
    }

    await salvarDataSorteio(chave, data);
    return reply(`✅ Sorteio do *${ev.nome}* liberado em *${formatarData(data)}*.`);
}