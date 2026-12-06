// bot/codigos/handlers/command/amigosecretodamas/presentes.js
// #pnatal | #pano (membro) -> valida, registra o presente e manda para a sala de check-in
// #aspresentes [natal|ano] (ADM) -> reenvia e fixa a lista de presentes no check-in
//
// Regras do presente: foto/vídeo + marcação SOMENTE de quem tirou + mensagem + comando no final.

import { EVENTOS, GRUPO_CHECKIN } from './config.js';
import { resolverEvento, ehAdmin, tag } from './utils.js';
import { baixarMidia, montarMidia, enviarMidiaComThumb } from '../brincadeiraNamoro/desafio.js';
import {
    buscarParticipante, buscarAmigo, jaSorteado, listarParticipantes,
    jaEnviouPresente, registrarPresente, idsComPresente,
    obterListaPresentes, salvarListaPresentes,
} from './dados.js';
import { validarPresente } from './validarPresente.js';

const LIMITE_LEGENDA = 800;             // máximo de caracteres do texto repassado ao check-in
const DURACAO_FIXO = 7 * 24 * 60 * 60;  // segundos (604800 = 7 dias | 2592000 = 30 dias)
const ESPERA_LISTA_MS = 3000;           // vários presentes seguidos geram UMA lista só, 3s depois do último

const RODAPE =
`🎁 ━━━━ ♡ ━━━━ 🎁
_Check-in • Amigo Secreto Damas da Night_`;

const comandoDe = (chave) => (chave === 'anonovo' ? '#pano' : '#pnatal');

// tira #pnatal / #pano / #presente [natal|ano] do texto
const limparComando = (texto) =>
    String(texto || '')
        .replace(/(^|\s)#(pnatal|pano)(?=\s|$)/gi, ' ')
        .replace(/(^|\s)#presente(?:[ \t]+(?:natal|anonovo|ano))?(?=\s|$)/gi, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .trim();

// ===================== #pnatal | #pano =====================
export async function tratarPresente(sock, message, from, jid, userId, img, texto, ctx, chaveCmd) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    let chave = chaveCmd;
    if (chave) {
        if (!EVENTOS[chave]?.ativo) return reply(`🚫 O ${EVENTOS[chave].nome} não está ativo.`);
    } else {
        const r = resolverEvento(texto);
        if (r.erro) return reply(r.erro);
        chave = r.chave;
    }
    const ev = EVENTOS[chave];

    const eu = await buscarParticipante(from, chave, userId);
    if (!eu) return reply(`🤔 Você não está inscrito(a) no *${ev.nome}*.`);

    if (!(await jaSorteado(from, chave))) {
        return reply(`⏳ O sorteio do *${ev.nome}* ainda não aconteceu. Primeiro descubra seu amigo com *#tirar*. 🎁`);
    }

    if (await jaEnviouPresente(from, chave, userId)) {
        return reply(`✅ Seu presente do *${ev.nome}* já foi registrado!`);
    }

    if (!img) {
        return reply(
            `📸 Envie uma *foto ou vídeo* do presente, marque com *@* quem você tirou, ` +
            `escreva uma mensagem e termine com *${comandoDe(chave)}*.`
        );
    }

    // só registra se marcou a pessoa certa, escreveu mensagem e pôs o comando no final
    const validacao = await validarPresente(message, from, chave, userId);
    if (!validacao.ok) return reply(validacao.erro);

    const amigo = await buscarAmigo(from, chave, userId);
    if (!amigo) return reply('⚠️ Não encontrei o seu amigo secreto. Avise um ADM.');

    const buffer = await baixarMidia(message);
    if (!buffer) return reply('⚠️ Não consegui baixar sua mídia. Envie de novo.');

    const conteudo = limparComando(validacao.texto);

    const novo = await registrarPresente(from, chave, userId, conteudo);
    if (!novo) return reply(`✅ Seu presente do *${ev.nome}* já foi registrado!`);

    const jidEu = eu.jid || jid;
    const jidAmigo = amigo.jid || amigo.jidPv || null;

    await reply(
        `🎁 ${tag(jidEu, userId)}, seu presente do *${ev.nome}* foi registrado` +
        `${GRUPO_CHECKIN ? ' e enviado para a sala de check-in' : ''}! ✅`,
        [jidEu].filter(Boolean)
    );

    // cópia do presente para a sala de check-in (mídia + quem enviou + para quem + texto)
    if (GRUPO_CHECKIN) {
        let legenda =
            `🎁 *PRESENTE DE ${chave === 'anonovo' ? 'ANO NOVO' : 'NATAL'}* ✅\n` +
            `👤 *De:* ${tag(jidEu, userId)}\n` +
            `🎯 *Para:* ${tag(jidAmigo, amigo.userId)}`;
        if (conteudo) {
            legenda += `\n\n📝 ${conteudo.length > LIMITE_LEGENDA ? conteudo.slice(0, LIMITE_LEGENDA) + '…' : conteudo}`;
        }
        const mentions = [...new Set([jidEu, jidAmigo, ...(ctx?.mentionedJid || [])].filter(Boolean))];
        try {
            await enviarMidiaComThumb(sock, GRUPO_CHECKIN, montarMidia(img, buffer, legenda, mentions));
        } catch (e) {
            console.error('[amigosecreto] erro ao enviar presente para o check-in:', e.message);
        }
    }

    // lista de presentes atualizada e fixada
    await atualizarListaPresentes(sock, from, chave);
}

// ===================== #aspresentes (ADM) =====================
export async function tratarListaPresentes(sock, message, from, jid, userId, texto, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }
    const { chave, erro } = resolverEvento(texto);
    if (erro) return reply(erro);

    if (!GRUPO_CHECKIN) return reply('⚠️ O grupo de check-in ainda não foi configurado (GRUPO_CHECKIN no config.js).');
    if (!(await jaSorteado(from, chave))) return reply('⏳ O sorteio ainda não aconteceu, não há lista de presentes.');

    await mostrarListaPresentes(sock, from, chave);
    return reply('📋 Lista de presentes atualizada na sala de check-in.');
}

// ===================== LISTA DE PRESENTES (SALA DE CHECK-IN) =====================
async function montarListaPresentes(grupoDados, chave) {
    const ev = EVENTOS[chave];
    const [participantes, enviados] = await Promise.all([
        listarParticipantes(grupoDados, chave),
        idsComPresente(grupoDados, chave),
    ]);

    const mentions = [];
    const contato = (jid, userId) => {
        if (jid) { mentions.push(jid); return `@${jid.split('@')[0]}`; }
        return `@${userId}`;
    };
    const numero = (i) => String(i + 1).padStart(2, '0');

    const enviou = participantes.filter((p) => enviados.has(p.userId));
    const pendentes = participantes.filter((p) => !enviados.has(p.userId));

    const linhas = (lista, bolinha) =>
        lista.length
            ? lista.map((p, i) => `${bolinha} ${numero(i)}. ${p.nome} - ${contato(p.jid, p.userId)}`).join('\n')
            : '—';

    const texto =
`╭══• ೋ•✧๑🎁๑✧•ೋ •══╮
${ev.emoji} *CHECK-IN • ${ev.nome}* ${ev.emoji}
*PRESENTES • DAMAS DA NIGHT*
╰══• ೋ•✧๑🎀๑✧•ೋ •══╯

✅ *Enviaram:* ${enviou.length} de ${participantes.length}
⏳ *Pendentes:* ${pendentes.length}

╭───────────────╮
✅ *JÁ ENVIARAM* ✅
╰───────────────╯
${linhas(enviou, '🟢')}

╭───────────────╮
⏳ *PENDENTES* ⏳
╰───────────────╯
${linhas(pendentes, '🔴')}



${RODAPE}`;

    return { texto, mentions };
}

// fila por destino: duas atualizações seguidas não geram duas listas ao mesmo tempo
const filas = new Map();
const agendados = new Map();

function enfileirar(destino, fn) {
    const anterior = filas.get(destino) || Promise.resolve();
    const atual = anterior
        .then(fn)
        .catch((e) => console.error(`[amigosecreto] erro na lista de presentes em ${destino}:`, e.message));
    filas.set(destino, atual);
    return atual;
}

// na hora (usado pelo #aspresentes)
export function mostrarListaPresentes(sock, grupoDados, chave) {
    if (!GRUPO_CHECKIN) return Promise.resolve();
    return enfileirar(GRUPO_CHECKIN, () => atualizar(sock, grupoDados, GRUPO_CHECKIN, chave));
}

// com espera de 3s: vários presentes seguidos viram UMA lista só. Retorna na hora.
export function atualizarListaPresentes(sock, grupoDados, chave) {
    if (!GRUPO_CHECKIN) return Promise.resolve();
    const k = `${grupoDados}:${chave}`;
    clearTimeout(agendados.get(k));
    agendados.set(k, setTimeout(() => {
        agendados.delete(k);
        enfileirar(GRUPO_CHECKIN, () => atualizar(sock, grupoDados, GRUPO_CHECKIN, chave));
    }, ESPERA_LISTA_MS));
    return Promise.resolve();
}

async function atualizar(sock, grupoDados, destino, chave) {
    if (!(await jaSorteado(grupoDados, chave))) return;

    // 1) remove a lista antiga (desafixa e apaga)
    const antigoId = await obterListaPresentes(destino, chave);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
        catch (e) { console.error('[amigosecreto] erro ao desafixar lista de presentes:', e.message); }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[amigosecreto] erro ao apagar lista de presentes antiga:', e.message); }
    }

    // 2) envia a nova
    const { texto, mentions } = await montarListaPresentes(grupoDados, chave);
    const enviada = await sock.sendMessage(destino, { text: texto, mentions });
    if (!enviada?.key?.id) return;
    await salvarListaPresentes(destino, chave, enviada.key.id);

    // 3) fixa a nova (o bot precisa ser admin do check-in ou o grupo permitir)
    try {
        await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO });
    } catch (e) {
        console.error(`[amigosecreto] não consegui fixar a lista de presentes em ${destino} (o bot é admin?):`, e.message);
    }
}