// bot/codigos/handlers/command/amigosecretodamas/index.js
// Roteador do Amigo Secreto Damas da Night (Natal e Ano Novo).
// Chame tratarAmigoSecreto(...) a partir do handler de comandos. Devolve true se tratou a mensagem
// (aí o handler pode parar), ou false se a mensagem não é do amigo secreto.
//
// Comandos (com os dois abertos, escreva "natal" ou "ano" junto: #insc natal | #tirar ano):
//   #insc | #inscrever            inscrição (foto + comando na descrição)
//   #tirar | #sortear             cada pessoa faz o seu sorteio (só depois da data do banco)
//   #amigo                        reenvia no PV quem você tirou
//   #desistir                     sai da lista (antes do sorteio)
//   #amigosecreto | #asr          regras
//   #ascomandos | #asc            comandos
//   ADM: #las | #listaamigosecreto, #asdata <natal|ano> dd/mm/aaaa hh:mm, #asreset <natal|ano> confirmar

import { CONFIG, GRUPOS_PERMITIDOS } from './config.js';
import { lerMensagem, temComando, resolverEvento, ehAdmin, extractDigits } from './utils.js';
import { garantirTabelas } from './dados.js';
import { tratarInscricao, tratarDesistir } from './inscricao.js';
import { mostrarListaAtualizada } from './listas.js';
import { tratarSorteio, tratarData } from './sorteio.js';
import { tratarAmigo } from './revelar.js';
import { mostrarRegras, mostrarComandos } from './regras.js';
import { tratarLimpeza } from './limpeza.js';

// Entrada para o messageHandler.js (mesma assinatura do handleBrincadeiraAcorrentados).
// Calcula jid e userId a partir da mensagem e chama o roteador.
export async function handleAmigoSecreto(sock, message, content, from, ownerNumbers = []) {
    const jid = message.key?.participant || message.key?.remoteJid;
    const userId = extractDigits(String(jid || ''));
    return tratarAmigoSecreto(sock, message, from, jid, userId, content, ownerNumbers);
}

export async function tratarAmigoSecreto(sock, message, from, jid, userId, content, ownerNumbers = []) {
    if (!CONFIG.ATIVA) return false;
    if (!String(from).endsWith('@g.us')) return false;

    const { img, texto } = lerMensagem(message, content);
    if (!texto.includes('#')) return false;

    const tem = (...cmds) => cmds.some((c) => temComando(texto, c));

    const ehInsc = tem('insc', 'inscrever');
    const ehAmigo = tem('amigo');
    const ehDesistir = tem('desistir');
    const ehRegras = tem('amigosecreto', 'asr');
    const ehComandos = tem('ascomandos', 'asc');
    const ehLista = tem('las', 'listaamigosecreto');
    const ehSorteio = tem('tirar', 'sortear');
    const ehData = tem('asdata');
    const ehReset = tem('asreset');

    const ehComando =
        ehInsc || ehAmigo || ehDesistir || ehRegras || ehComandos || ehLista || ehSorteio || ehData || ehReset;
    if (!ehComando) return false;

    if (CONFIG.SOMENTE_GRUPOS_PERMITIDOS && !GRUPOS_PERMITIDOS.includes(from)) return false;

    try {
        await garantirTabelas();

        if (ehInsc) { await tratarInscricao(sock, message, from, jid, userId, img, texto); return true; }
        if (ehSorteio) { await tratarSorteio(sock, message, from, jid, userId, texto); return true; }
        if (ehAmigo) { await tratarAmigo(sock, message, from, jid, userId, texto); return true; }
        if (ehDesistir) { await tratarDesistir(sock, message, from, jid, userId, texto); return true; }
        if (ehRegras) { await mostrarRegras(sock, from, message); return true; }
        if (ehComandos) { await mostrarComandos(sock, from, message); return true; }
        if (ehData) { await tratarData(sock, message, from, jid, userId, texto, ownerNumbers); return true; }
        if (ehReset) { await tratarLimpeza(sock, message, from, jid, userId, texto, ownerNumbers); return true; }

        if (ehLista) {
            if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
                await sock.sendMessage(from, { text: '🚫 Só ADM pode pedir a lista do amigo secreto.' }, { quoted: message });
                return true;
            }
            const { chave, erro } = resolverEvento(texto);
            if (erro) {
                await sock.sendMessage(from, { text: erro }, { quoted: message });
                return true;
            }
            await mostrarListaAtualizada(sock, from, chave);
            return true;
        }
    } catch (e) {
        console.error('[amigosecreto] erro ao tratar comando:', e);
        try {
            await sock.sendMessage(from, { text: '❌ Ocorreu um erro. Tente novamente em instantes.' }, { quoted: message });
        } catch { /* ignora */ }
        return true;
    }

    return false;
}