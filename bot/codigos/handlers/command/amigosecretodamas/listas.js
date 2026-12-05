// bot/codigos/handlers/command/amigosecretodamas/listas.js
// Lista de inscritos do amigo secreto.
//  - #las / #listaamigosecreto (ADM): envia a lista atualizada no grupo onde foi digitado,
//    FIXA a nova e REMOVE a antiga
//  - atualizarListaFixada: a cada inscrição/desistência/sorteio, envia a lista nova em
//    GRUPOS_LISTA_FIXADA, apaga a antiga e fixa a nova
//  - a lista termina com uma linha vazia numerada + "#insc natal" pronto: a pessoa copia,
//    escreve o nome na linha vazia e envia com a foto

import { listarParticipantes, jaSorteado, obterListaFixada, salvarListaFixada } from './dados.js';
import { GRUPOS_LISTA_FIXADA, GRUPO_PRINCIPAL, EVENTOS, CONFIG } from './config.js';
import { formatarData } from './utils.js';

const MARCAR_NA_FIXADA = true;         // true = marca todos com @ (notifica o grupo inteiro)
const DURACAO_FIXO = 7 * 24 * 60 * 60; // segundos (604800 = 7 dias | 2592000 = 30 dias)
const ESPERA_LISTA_MS = 3000;          // várias mudanças seguidas geram UMA lista só, 3s depois da última

const RODAPE =
`🎁 ━━━━ ♡ ━━━━ 🎁
_Amigo Secreto • Damas da Night_`;

const numero = (i) => String(i + 1).padStart(2, '0');

async function montarLista(grupoDados, chave, marcar) {
    const ev = EVENTOS[chave];
    const [participantes, sorteado] = await Promise.all([
        listarParticipantes(grupoDados, chave),
        jaSorteado(grupoDados, chave),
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

    const vazia = `${ev.emoji} ${numero(participantes.length)}. `; // linha para a pessoa escrever o nome
    const linhas = participantes
        .map((p, i) => `${ev.emoji} ${numero(i)}. ${p.nome} - zap : ${contato(p.jid, p.userId)}`)
        .concat(sorteado ? [] : [vazia])
        .join('\n');

    const comandoInsc = `#insc ${chave === 'anonovo' ? 'ano' : 'natal'}`;

    const situacao = sorteado
        ? `🔒 *Sorteio liberado!* Digite *#tirar* para descobrir quem você tirou.`
        : `📝 *Para entrar:* copie esta lista, escreva seu *nome* na linha vazia e envie com sua *foto*.`;

    const texto =
`╭══• ೋ•✧๑🎁๑✧•ೋ •══╮
${ev.emoji} *${ev.nome}* ${ev.emoji}
*DAMAS DA NIGHT*
╰══• ೋ•✧๑🎀๑✧•ೋ •══╯

📅 *Inscrições até:* ${formatarData(ev.inscricaoAte)}
🎅 *Troca dos presentes:* ${formatarData(ev.dataTroca)}
💰 *Mínimo:* ${CONFIG.DC_MINIMO} DCs
👥 *Inscritos:* ${participantes.length}

${situacao}

╭───────────────╮
🎁 *INSCRITOS* 🎁
╰───────────────╯
${linhas}

${RODAPE}${sorteado ? '' : `\n\n${comandoInsc}`}`;

    return { texto, mentions };
}

// ===================== FILAS =====================
const filas = new Map();
const agendados = new Map();

function enfileirar(chaveFila, fn) {
    const anterior = filas.get(chaveFila) || Promise.resolve();
    const atual = anterior
        .then(fn)
        .catch((e) => console.error(`[amigosecreto] erro ao atualizar lista fixada em ${chaveFila}:`, e.message));
    filas.set(chaveFila, atual);
    return atual;
}

// #las / #listaamigosecreto: na hora, envia a lista atualizada no grupo onde foi digitado,
// apaga a desatualizada e FIXA a nova.
export function mostrarListaAtualizada(sock, from, chave) {
    return enfileirar(`${from}:${chave}`, () => atualizar(sock, GRUPO_PRINCIPAL, from, chave));
}

// grupoDados = grupo onde a pessoa se inscreveu. Envia e fixa em cada grupo de GRUPOS_LISTA_FIXADA.
// Retorna na hora (quem chamou não fica esperando).
export function atualizarListaFixada(sock, grupoDados, chave) {
    const k = `${grupoDados}:${chave}`;
    clearTimeout(agendados.get(k));
    agendados.set(k, setTimeout(() => {
        agendados.delete(k);
        for (const destino of GRUPOS_LISTA_FIXADA) {
            enfileirar(`${destino}:${chave}`, () => atualizar(sock, grupoDados, destino, chave));
        }
    }, ESPERA_LISTA_MS));
    return Promise.resolve();
}

async function atualizar(sock, grupoDados, destino, chave) {
    // 1) remove a lista antiga do destino (desafixa e apaga)
    const antigoId = await obterListaFixada(destino, chave);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
        catch (e) { console.error('[amigosecreto] erro ao desafixar:', e.message); }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[amigosecreto] erro ao apagar lista antiga:', e.message); }
    }

    // 2) envia a lista nova
    const { texto, mentions } = await montarLista(grupoDados, chave, MARCAR_NA_FIXADA);
    const enviada = await sock.sendMessage(
        destino,
        MARCAR_NA_FIXADA ? { text: texto, mentions } : { text: texto }
    );
    if (!enviada?.key?.id) return;
    await salvarListaFixada(destino, chave, enviada.key.id);

    // 3) fixa a nova (o bot precisa ser admin do destino ou o grupo permitir)
    try {
        await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO });
    } catch (e) {
        console.error(`[amigosecreto] não consegui fixar em ${destino} (o bot é admin?):`, e.message);
    }
}