// bot/codigos/handlers/command/brincadeiraacorrentados/index.js
// Roteador da Brincadeira dos Acorrentados.
// Chame tratarAcorrentados(...) a partir do handler de comandos. Devolve true se tratou a mensagem
// (aí o handler pode parar), ou false se a mensagem não é dos acorrentados.
//
// Comandos:
//   #ficha                   ficha de inscrição pronta para copiar
//   #entrar | #ne            inscrição (foto/vídeo + ficha com NOME + #entrar)
//   #pedido | #np            pedido para ficar acorrentado(a)
//   #aceito | #na            aceita o pedido
//   #inscritos | #ni         lista dos participantes e das duplas (texto)
//   #acorrentados + foto/vídeo + texto   check-in do dia (vai para a sala de check-in)
//   #acorrentados | #ac      regras (comando sozinho, sem foto/vídeo e sem texto)
//   #acomandos | #acc        comandos
//   #c | #cumpri | #cumprir  cumpre o desafio ativo
//   ADM: #ndesafio | #nd, #ndstatus | #nds, #vd [n|todos], #dlista | #dl, #bnz
//   ADM: #fecharinscricoes | #fecharins, #abririnscricoes | #abririns, #limparinscritos | #limparins

import { CONFIG, GRUPOS_PERMITIDOS, GRUPO_MODERACAO } from './config.js';
import { lerMensagem, temComando } from './utils.js';
import { garantirTabelas } from './dados.js';
import { tratarEntrar } from './inscricao.js';
import { tratarPedido, tratarAceito } from './pedidos.js';
import { mostrarLista, mostrarListaAtualizada } from './listas.js';
import { mostrarRegras, mostrarComandos, mostrarFicha } from './regras.js';
import { tratarDesafio, tratarCumpri, tratarStatusDesafio, tratarVerDesafio, tratarCheckin } from './desafio.js';
import { tratarLimpeza } from './limpeza.js';
import { tratarAbrirFecharInscricoes, tratarLimparInscritos } from './inscricoesAdmin.js';
import { iniciarVerificadorFim } from './fim.js';

// true = mostra no console tudo que chega com "#" (útil para descobrir por que um comando não responde)
const DEBUG = false;

// também pode ser chamado direto na conexão do bot (quando o WhatsApp abrir) para o aviso de fim
// funcionar mesmo sem ninguém digitar comando
export { iniciarVerificadorFim as iniciarAcorrentados };

export async function tratarAcorrentados(sock, message, from, jid, userId, content, ownerNumbers = []) {
    if (!CONFIG.ATIVA) return false;
    if (!String(from).endsWith('@g.us')) return false;

    const { img, texto, ctx } = lerMensagem(message, content);
    if (!texto.includes('#')) return false;

    const lower = texto.toLowerCase().trim();
    const tem = (...cmds) => cmds.some((c) => temComando(texto, c));

    const noPrincipal = GRUPOS_PERMITIDOS.includes(from);
    const naModeracao = from === GRUPO_MODERACAO;
    const liberado = !CONFIG.SOMENTE_GRUPOS_PERMITIDOS || noPrincipal;

    if (DEBUG) {
        console.log(`[acorrentados] chegou | grupo=${from} | principal=${noPrincipal} | texto="${texto.slice(0, 40)}"`);
    }

    // comandos de ADM que também podem ser digitados na salinha de acompanhamento
    const ehVd = /^#vd(\s|$)/.test(lower);
    const ehDl = tem('dlista', 'dl');
    const ehNds = tem('ndstatus', 'nds');
    const ehBnz = tem('bnz');
    const ehAbrirIns = tem('abririnscricoes', 'abririns');
    const ehFecharIns = tem('fecharinscricoes', 'fecharins');
    const ehLimparIns = tem('limparinscritos', 'limparins');
    const adminNaSalinha = ehVd || ehDl || ehNds || ehBnz || ehAbrirIns || ehFecharIns || ehLimparIns;

    const ehComando =
        adminNaSalinha ||
        tem('ficha', 'entrar', 'ne', 'pedido', 'np', 'aceito', 'na', 'inscritos', 'ni', 'acorrentados', 'ac',
            'acomandos', 'acc', 'cumpri', 'cumprir', 'c', 'ndesafio', 'nd');
    if (!ehComando) return false;

    if (!(liberado || (adminNaSalinha && naModeracao))) return false;

    iniciarVerificadorFim(sock);

    try {
        await garantirTabelas();

        if (ehVd) { await tratarVerDesafio(sock, message, from, jid, userId, ownerNumbers, lower); return true; }
        if (ehDl) { await mostrarListaAtualizada(sock, message, from); return true; }
        if (ehNds) { await tratarStatusDesafio(sock, message, from, jid, userId, ownerNumbers); return true; }
        if (ehBnz) { await tratarLimpeza(sock, message, from, jid, userId, ownerNumbers); return true; }
        if (ehAbrirIns) { await tratarAbrirFecharInscricoes(sock, message, from, jid, userId, ownerNumbers, true); return true; }
        if (ehFecharIns) { await tratarAbrirFecharInscricoes(sock, message, from, jid, userId, ownerNumbers, false); return true; }
        if (ehLimparIns) { await tratarLimparInscritos(sock, message, from, jid, userId, ownerNumbers); return true; }

        // daqui para baixo, só no grupo principal
        if (!liberado) return false;

        if (tem('ficha')) { await mostrarFicha(sock, from, message); return true; }
        if (tem('entrar', 'ne')) { await tratarEntrar(sock, message, from, jid, userId, img, texto); return true; }
        if (tem('pedido', 'np')) { await tratarPedido(sock, message, from, jid, userId, texto, ctx); return true; }
        if (tem('aceito', 'na')) { await tratarAceito(sock, message, from, jid, userId, ctx); return true; }
        if (tem('inscritos', 'ni')) { await mostrarLista(sock, message, from); return true; }

        // #acorrentados sozinho = regras | #acorrentados com mídia OU com texto = tentativa de check-in
        // (o tratarCheckin exige foto/vídeo + texto e recusa o que vier só com texto ou só com mídia)
        const textoSemComando = texto
            .replace(/(^|\s)#acorrentados(?=\s|$)/gi, ' ')
            .replace(/@\d+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (tem('acorrentados') && (img || textoSemComando)) {
            await tratarCheckin(sock, message, from, jid, userId, img, texto);
            return true;
        }
        if (tem('acorrentados', 'ac')) { await mostrarRegras(sock, from, message); return true; }
        if (tem('acomandos', 'acc')) { await mostrarComandos(sock, from, message); return true; }
        if (tem('ndesafio', 'nd')) { await tratarDesafio(sock, message, from, jid, userId, img, texto, ownerNumbers); return true; }
        if (tem('cumpri', 'cumprir', 'c')) { await tratarCumpri(sock, message, from, jid, userId, img, texto); return true; }
    } catch (e) {
        console.error('[acorrentados] erro ao tratar comando:', e);
        try {
            await sock.sendMessage(from, { text: '❌ Ocorreu um erro. Tente novamente em instantes.' }, { quoted: message });
        } catch { /* ignora */ }
        return true;
    }

    return false;
}