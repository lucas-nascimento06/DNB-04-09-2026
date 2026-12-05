// bot/codigos/handlers/command/amigosecretodamas/inscricao.js
// #insc | #inscrever [natal|ano] -> inscrição com foto + nome (na lista copiada do #las)
// #desistir [natal|ano]          -> sai da lista (só antes do sorteio)

import { CONFIG, EVENTOS } from './config.js';
import { resolverEvento } from './utils.js';
import {
    obterDCs, baixarFotoBase64, salvarParticipante, jaSorteado,
    buscarParticipante, removerParticipante,
} from './dados.js';
import { atualizarListaFixada } from './listas.js';

// Pega o nome que a pessoa escreveu na linha vazia da lista copiada (ex.: "🎄 08. Maria").
// Linhas já preenchidas pelo bot têm "zap :" e são ignoradas.
function extrairNome(texto, pushName, userId) {
    let nome = '';
    for (const l of String(texto).split('\n')) {
        if (/zap\s*:/i.test(l)) continue;
        const m = l.match(/^[^\p{L}\d\n]*\d{1,3}\s*[.)-]\s*(.+)$/u);
        if (m) nome = m[1];
    }

    // sem lista: aceita só o nome na legenda (ex.: "#insc natal Maria")
    if (!nome) {
        const limpo = String(texto)
            .replace(/#\w+/g, '')
            .replace(/\b(natal|anonovo|ano)\b/gi, '')
            .trim();
        if (limpo && !limpo.includes('\n') && limpo.length <= 40) nome = limpo;
    }

    nome = nome.replace(/[*_~@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return nome || (pushName || '').trim() || userId;
}

export async function tratarInscricao(sock, message, from, jid, userId, img, texto) {
    const t0 = Date.now();
    const log = (passo) => console.log(`[amigosecreto-inscricao] ${userId} | ${passo} | +${Date.now() - t0}ms`);
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    // foto obrigatória (vídeo não: a foto é guardada para o #tirar)
    const ehFoto = !!img && String(img.mimetype || '').startsWith('image');
    if (!ehFoto) {
        return reply(
            `📸 Para se inscrever no *${ev.nome}*, digite *#las*, copie a lista, escreva seu *nome* na linha vazia e envie junto com uma *foto*.`
        );
    }

    if (await jaSorteado(from, chave)) {
        return reply(`🔒 O sorteio do *${ev.nome}* já foi realizado. As inscrições estão encerradas.`);
    }

    if (CONFIG.BLOQUEAR_INSCRICAO_APOS_PRAZO && Date.now() > new Date(ev.inscricaoAte).getTime()) {
        return reply(`⏰ O prazo de inscrição do *${ev.nome}* já terminou.`);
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
            `Para participar do *${ev.nome}* você precisa ter pelo menos *${CONFIG.DC_MINIMO} DCs*.\n\n` +
            `💰 Você tem: *${dcs} DCs*\n` +
            `📉 Faltam: *${faltam} DCs*\n\n` +
            `Junte mais DCs e envie a foto novamente. 📸`
        );
    }

    // nome = o que a pessoa escreveu na lista (ou o nome do perfil, se não escreveu)
    const nome = extrairNome(texto, message.pushName, userId);

    // número "real" (s.whatsapp.net) para o envio no PV, quando o WhatsApp informar
    const pn = message.key?.participantPn || message.key?.participantAlt || null;
    const jidPv = pn && pn.endsWith('@s.whatsapp.net')
        ? pn
        : (jid.endsWith('@s.whatsapp.net') ? jid : null);

    const fotoBase64 = await baixarFotoBase64(message);
    if (!fotoBase64) return reply('⚠️ Não consegui baixar sua foto. Envie de novo.');

    const { novo } = await salvarParticipante(from, chave, { userId, jid, jidPv, nome, fotoBase64 });
    log(novo ? 'SALVO (novo)' : 'SALVO (atualizado)');

    if (novo) {
        await reply(
            `✅ Inscrição confirmada!\n\n` +
            `${ev.emoji} *${ev.nome}*\n` +
            `👤 Nome: *${nome}*\n\n` +
            `Você foi adicionado(a) na lista do amigo secreto *Damas da Night* 🎁. Boa sorte!`
        );
    } else {
        await reply(`ℹ️ Você já está na lista do *${ev.nome}* ${ev.emoji}. Seus dados e sua foto foram atualizados!`);
    }

    // publica e fixa a lista atualizada
    await atualizarListaFixada(sock, from, chave);
}

export async function tratarDesistir(sock, message, from, jid, userId, texto) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    if (await jaSorteado(from, chave)) {
        return reply(`🔒 O sorteio do *${ev.nome}* já foi feito, não dá mais para sair. Fale com um ADM.`);
    }

    const eu = await buscarParticipante(from, chave, userId);
    if (!eu) return reply(`🤔 Você não está inscrito(a) no *${ev.nome}*.`);

    await removerParticipante(from, chave, userId);
    await reply(`👋 Você saiu da lista do *${ev.nome}* ${ev.emoji}. Se mudar de ideia, é só se inscrever de novo!`);
    await atualizarListaFixada(sock, from, chave);
}