// bot/codigos/handlers/command/amigosecretodamas/inscricao.js
// #insc | #inscrever [natal|ano] -> inscrição com foto + ficha preenchida (NOME:)
// #desistir [natal|ano]          -> sai da lista (só antes do sorteio)

import { CONFIG, EVENTOS } from './config.js';
import { resolverEvento, extractDigits } from './utils.js';
import {
    obterDCs, baixarFotoBase64, salvarParticipante, jaSorteado,
    buscarParticipante, removerParticipante,
} from './dados.js';
import { atualizarListaFixada } from './listas.js';

// Lê o nome que a pessoa escreveu na linha "👤 *SEU NOME*: Maria" (ou "👤 NOME: Maria") da ficha.
function extrairNome(texto, pushName, userId) {
    let nome = '';
    const m = String(texto).match(/^[^\n]*\bNOME\b[ \t*_~]*:[ \t*_~]*(.+)$/imu);
    if (m) nome = m[1];

    // sem ficha: aceita só o nome na legenda (ex.: "#insc natal Maria")
    if (!nome) {
        const limpo = String(texto)
            .replace(/#\w+/g, '')
            .replace(/\b(natal|anonovo|ano)\b/gi, '')
            .trim();
        if (limpo && !limpo.includes('\n') && limpo.length <= 40) nome = limpo;
    }

    nome = nome.replace(/[*_~@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);

    // sem nome de verdade (vazio ou só símbolos): devolve '' para a inscrição ser barrada
    return /\p{L}/u.test(nome) ? nome : '';
}

export async function tratarInscricao(sock, message, from, jid, userId, img, texto) {
    const t0 = Date.now();
    const log = (passo) => console.log(`[amigosecreto-inscricao] ${userId} | ${passo} | +${Date.now() - t0}ms`);
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);
    const ev = EVENTOS[chave];

    // já inscrito: não atualiza nada, só avisa
    const jaInscrito = await buscarParticipante(from, chave, userId);
    if (jaInscrito) {
        return reply(`ℹ️ Você já está na lista do amigo secreto *${ev.nome}* ${ev.emoji}. Não precisa se inscrever de novo!`);
    }

    // foto e nome são obrigatórios (vídeo não vale: a foto é guardada para o #tirar)
    const ehFoto = !!img && String(img.mimetype || '').startsWith('image');
    const nome = extrairNome(texto, message.pushName, userId);

    if (!ehFoto || !nome) {
        const faltando = [];
        if (!ehFoto) faltando.push('📸 a *foto*');
        if (!nome) faltando.push('👤 o *nome*');
        return reply(
            `🚫 *INSCRIÇÃO NÃO REALIZADA!*\n\n` +
            `Faltou preencher: ${faltando.join(' e ')}.\n\n` +
            `Para se inscrever no *${ev.nome}*, digite *${chave === 'anonovo' ? '#lan' : '#ln'}*, copie a ficha, escreva seu *nome* e envie a ficha junto com uma *foto*. Não altere nada na ficha para o bot poder fazer a leitura e a inscrição corretamente.`
        );
    }

    if (await jaSorteado(from, chave)) {
        return reply(`🔒 O sorteio do *${ev.nome}* já foi realizado. As inscrições estão encerradas.`);
    }

    if (CONFIG.BLOQUEAR_INSCRICAO_APOS_PRAZO && Date.now() > new Date(ev.inscricaoAte).getTime()) {
        return reply(`⏰ O prazo de inscrição do *${ev.nome}* já terminou.`);
    }

    // número "real" (s.whatsapp.net) para o PV, já resolvido no index.js
    const jidPv = message.__jidPv || (jid.endsWith('@s.whatsapp.net') ? jid : null);

    // DCs: testa o número real (userId) e, como reserva, o número do jid original
    const dcs = await obterDCs(userId, jidPv?.split('@')[0], extractDigits(String(jid || '')));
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

    const fotoBase64 = await baixarFotoBase64(message);
    if (!fotoBase64) return reply('⚠️ Não consegui baixar sua foto. Envie de novo.');

    const { novo } = await salvarParticipante(from, chave, { userId, jid, jidPv, nome, fotoBase64 });
    log(novo ? 'SALVO (novo)' : 'JÁ EXISTIA (corrida de duas mensagens)');

    // duas mensagens quase simultâneas: a segunda só avisa, sem repetir a confirmação
    if (!novo) {
        return reply(`ℹ️ Você já está na lista do amigo secreto *${ev.nome}* ${ev.emoji}. Não precisa se inscrever de novo!`);
    }

    await reply(
        `✅ Inscrição confirmada!\n\n` +
        `${ev.emoji} *${ev.nome}*\n` +
        `👤 Nome: *${nome}*\n\n` +
        `Você foi adicionado(a) na lista do amigo secreto *Damas da Night* 🎁. Boa sorte!`
    );

    // apaga a lista antiga, envia a nova e fixa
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