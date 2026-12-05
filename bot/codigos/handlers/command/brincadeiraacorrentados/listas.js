// bot/codigos/handlers/command/brincadeiraacorrentados/listas.js
// Lista de participantes (inscritos e duplas acorrentadas, com a data de término).
//  - mostrarLista: resposta aos comandos #inscritos, #ni
//  - mostrarListaAtualizada: #dlista / #dl (ADM) - envia a lista atualizada no grupo onde foi digitado,
//    FIXA a nova e REMOVE a antiga
//  - atualizarListaFixada: a cada mudança, envia a lista nova em GRUPOS_LISTA_FIXADA,
//    apaga a antiga e fixa a nova

import { listarDuplas, listarParticipantes, obterListaFixada, salvarListaFixada } from './dados.js';
import { GRUPOS_LISTA_FIXADA, GRUPO_PRINCIPAL } from './config.js';
import { formatarData } from './utils.js';

const MARCAR_NA_FIXADA = true;         // true = marca todos com @ (notifica o grupo inteiro)
const DURACAO_FIXO = 7 * 24 * 60 * 60; // segundos (86400 = 24h | 604800 = 7 dias | 2592000 = 30 dias)
const ESPERA_LISTA_MS = 3000;          // várias mudanças seguidas geram UMA lista só, 3s depois da última

const CORACAO_INSCRITOS = '❤️';
const CORACAO_DUPLAS = '💘';

const RODAPE =
`⛓️ ━━━━ ♡ ━━━━ ⛓️
_Brincadeira dos Acorrentados • Damas da Night_`;

const CABECALHO =
`╭══• ೋ•✧๑⛓️๑✧•ೋ •══╮
⛓️ *ACORRENTADOS(A) DAMAS DA NIGHT* ⛓️
╰══• ೋ•✧๑🔗๑✧•ೋ •══╯

📝 *LISTA DOS PARTICIPANTES*`;

const numero = (i) => String(i + 1).padStart(2, '0');

async function montarLista(grupoDados, marcar) {
    const [participantes, duplas] = await Promise.all([
        listarParticipantes(grupoDados),
        listarDuplas(grupoDados),
    ]);

    const mentions = [];

    // marcar=true: "@lid" (o texto do @ precisa ser igual à parte antes do "@" do jid)
    const contato = (jid, userId) => {
        if (!marcar) return `wa.me/${userId}`;
        if (jid) {
            mentions.push(jid);
            return `@${jid.split('@')[0]}`;
        }
        return `@${userId}`;
    };

    const numerar = (linhas, coracao) =>
        linhas.length
            ? linhas.map((l, i) => `${coracao} ${numero(i)}. ${l}`).join('\n')
            : `${coracao} 01.`;

    const inscritos = participantes
        .filter((p) => !p.emDupla)
        .map((p) => `${p.nome} - zap : ${contato(p.jid, p.userId)}`);

    const acorrentados = duplas.map(
        (d) =>
            `${d.nome_a || d.user_a} (${contato(d.jid_a, d.user_a)}) ⛓️ ` +
            `${d.nome_b || d.user_b} (${contato(d.jid_b, d.user_b)})\n` +
            `      ⏳ _até ${formatarData(d.termina_em)}_`
    );

    const texto =
`${CABECALHO}

╭───────────────╮
🔓 *INSCRITOS* 🔓
╰───────────────╯
${numerar(inscritos, CORACAO_INSCRITOS)}

╭───────────────╮
⛓️ *DUPLAS ACORRENTADAS* ⛓️
╰───────────────╯
${numerar(acorrentados, CORACAO_DUPLAS)}

${RODAPE}`;

    return { texto, mentions };
}

// resposta aos comandos de lista (#inscritos, #ni)
export async function mostrarLista(sock, message, from) {
    const { texto, mentions } = await montarLista(from, true);
    return sock.sendMessage(from, { text: texto, mentions }, { quoted: message });
}

// ===================== LISTA FIXADA AUTOMÁTICA =====================
const filas = new Map();
const agendados = new Map();

function enfileirar(destino, fn) {
    const anterior = filas.get(destino) || Promise.resolve();
    const atual = anterior
        .then(fn)
        .catch((e) => console.error(`[acorrentados] erro ao atualizar lista fixada em ${destino}:`, e.message));
    filas.set(destino, atual);
    return atual;
}

// #dlista / #dl: na hora, envia a lista atualizada do grupo principal no grupo onde foi digitado,
// apaga a desatualizada e FIXA a nova.
export function mostrarListaAtualizada(sock, message, from) {
    return enfileirar(from, () => atualizar(sock, GRUPO_PRINCIPAL, from));
}

// grupoDados = grupo onde a pessoa se inscreveu. Envia e fixa em cada grupo de GRUPOS_LISTA_FIXADA.
// Retorna na hora (quem chamou não fica esperando).
export function atualizarListaFixada(sock, grupoDados) {
    clearTimeout(agendados.get(grupoDados));
    agendados.set(grupoDados, setTimeout(() => {
        agendados.delete(grupoDados);
        for (const destino of GRUPOS_LISTA_FIXADA) {
            enfileirar(destino, () => atualizar(sock, grupoDados, destino));
        }
    }, ESPERA_LISTA_MS));
    return Promise.resolve();
}

async function atualizar(sock, grupoDados, destino) {
    // 1) remove a lista antiga do destino (desafixa e apaga)
    const antigoId = await obterListaFixada(destino);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
        catch (e) { console.error('[acorrentados] erro ao desafixar:', e.message); }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[acorrentados] erro ao apagar lista antiga:', e.message); }
    }

    // 2) envia a lista nova
    const { texto, mentions } = await montarLista(grupoDados, MARCAR_NA_FIXADA);
    const enviada = await sock.sendMessage(
        destino,
        MARCAR_NA_FIXADA ? { text: texto, mentions } : { text: texto }
    );
    if (!enviada?.key?.id) return;
    await salvarListaFixada(destino, enviada.key.id);

    // 3) fixa a nova (o bot precisa ser admin do destino ou o grupo permitir)
    try {
        await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO });
    } catch (e) {
        console.error(`[acorrentados] não consegui fixar em ${destino} (o bot é admin?):`, e.message);
    }
}
