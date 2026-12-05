// bot/codigos/handlers/command/brincadeiraacorrentados/fim.js
// Verificador do FIM DA CORRENTE: de tempos em tempos confere se alguma dupla passou do prazo,
// avisa no grupo (com agradecimento), libera a dupla e atualiza a lista fixada.

import { CONFIG, GRUPO_PRINCIPAL } from './config.js';
import { garantirTabelas, duplasVencidas, encerrarDupla } from './dados.js';
import { atualizarListaFixada } from './listas.js';

let sockAtual = null;
let timer = null;
let rodando = false;

// Pode ser chamado várias vezes: só cria o timer uma vez e sempre guarda o sock mais recente
// (assim continua funcionando depois que o bot reconecta).
export function iniciarVerificadorFim(sock) {
    if (sock) sockAtual = sock;
    if (timer) return;
    timer = setInterval(verificar, CONFIG.VERIFICAR_FIM_MS);
    verificar();
}

const nomeTag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

async function avisarFim(sock, d) {
    const mentions = [d.jid_a, d.jid_b].filter(Boolean);
    const texto =
        `🔓 *FIM DA CORRENTE!* 🔓\n\n` +
        `Os *${d.dias} dias* de ${nomeTag(d.jid_a, d.user_a)} e ${nomeTag(d.jid_b, d.user_b)} acabaram. Vocês estão livres! 🎉\n\n` +
        `💛 Obrigado por participarem da brincadeira dos acorrentados! Foram dias de muitas aventuras, e foi uma alegria ter vocês com a gente.\n\n` +
        `_Brincadeira dos Acorrentados • Damas da Night_ ⛓️`;
    await sock.sendMessage(d.grupo || GRUPO_PRINCIPAL, { text: texto, mentions });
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
                await avisarFim(sockAtual, d);
                await encerrarDupla(d.id);
                grupos.add(d.grupo);
                console.log(`[acorrentados] corrente encerrada: ${d.user_a} + ${d.user_b}`);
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
