// bot/codigos/handlers/command/brincadeiraacorrentados/fim.js
// FIM DA CORRENTE.
//  - liberarDupla: chamado pelo desafio.js quando os DOIS da dupla cumprem o desafio final (CONFIG.DESAFIO_FINAL).
//    Avisa no grupo, libera a dupla e atualiza a lista fixada.
//  - verificador por prazo (opcional): só roda se CONFIG.LIBERAR_POR_PRAZO = true. Libera as duplas cuja
//    data prevista já passou, mesmo sem terem cumprido o desafio final.

import { CONFIG, GRUPO_PRINCIPAL } from './config.js';
import { garantirTabelas, duplasVencidas, encerrarDupla } from './dados.js';
import { atualizarListaFixada } from './listas.js';

let sockAtual = null;
let timer = null;
let rodando = false;

// Pode ser chamado várias vezes: guarda o sock mais recente (continua funcionando depois que o bot reconecta).
// O timer do prazo só é criado se CONFIG.LIBERAR_POR_PRAZO estiver ligado.
export function iniciarVerificadorFim(sock) {
    if (sock) sockAtual = sock;
    if (!CONFIG.LIBERAR_POR_PRAZO) return;
    if (timer) return;
    timer = setInterval(verificar, CONFIG.VERIFICAR_FIM_MS);
    verificar();
}

const nomeTag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

async function avisarFim(sock, d, concluiu) {
    const mentions = [d.jid_a, d.jid_b].filter(Boolean);
    const quem = `${nomeTag(d.jid_a, d.user_a)} e ${nomeTag(d.jid_b, d.user_b)}`;
    const motivo = concluiu
        ? `${quem} cumpriram o *desafio final* e a corrente de vocês acabou. Vocês estão livres! 🎉`
        : `A corrente de ${quem} acabou. Vocês estão livres! 🎉`;
    const texto =
        `🔓 *FIM DA CORRENTE!* 🔓\n\n` +
        `${motivo}\n\n` +
        `💛 Obrigado por participarem da brincadeira dos acorrentados! Foram dias de muitas aventuras, e foi uma alegria ter vocês com a gente.\n\n` +
        `_Brincadeira dos Acorrentados • Damas da Night_ ⛓️`;
    await sock.sendMessage(d.grupo || GRUPO_PRINCIPAL, { text: texto, mentions });
}

// Libera a dupla que concluiu o desafio final.
// d = { id, grupo, user_a, user_b, jid_a, jid_b }
export async function liberarDupla(sock, d) {
    // encerra primeiro (atômico): se os dois mandarem ao mesmo tempo, só um dos dois avisa
    const encerrou = await encerrarDupla(d.id);
    if (!encerrou) return;
    console.log(`[acorrentados] corrente encerrada (desafio final cumprido): ${d.user_a} + ${d.user_b}`);
    try {
        await avisarFim(sock, d, true);
    } catch (e) {
        console.error('[acorrentados] erro ao avisar o fim da corrente:', e.message);
    }
    await atualizarListaFixada(sock, d.grupo || GRUPO_PRINCIPAL);
}

async function verificar() {
    if (rodando || !sockAtual) return;
    rodando = true;
    try {
        await garantirTabelas();
        const vencidas = await duplasVencidas();
        const grupos = new Set();

        for (const d of vencidas) {
            try {
                // avisa primeiro; só libera a dupla se o aviso foi enviado (se falhar, tenta de novo no próximo ciclo)
                await avisarFim(sockAtual, d, false);
                await encerrarDupla(d.id);
                grupos.add(d.grupo);
                console.log(`[acorrentados] corrente encerrada por prazo: ${d.user_a} + ${d.user_b}`);
            } catch (e) {
                console.error(`[acorrentados] erro ao encerrar a dupla ${d.id}:`, e.message);
            }
        }

        for (const g of grupos) await atualizarListaFixada(sockAtual, g);
    } catch (e) {
        console.error('[acorrentados] erro no verificador de fim:', e.message);
    } finally {
        rodando = false;
    }
}