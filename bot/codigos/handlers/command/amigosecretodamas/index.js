// bot/codigos/handlers/command/amigosecretodamas/index.js
// Roteador do Amigo Secreto Damas da Night (Natal e Ano Novo).
// Chame tratarAmigoSecreto(...) a partir do handler de comandos. Devolve true se tratou a mensagem
// (aí o handler pode parar), ou false se a mensagem não é do amigo secreto.
//
// Comandos (com os dois abertos, escreva "natal" ou "ano": #insc natal | #tirar ano):
//   #las #lasnatal #las natal #lnatal #l natal #ln   envia SÓ a ficha de inscrição (qualquer pessoa)
//   #insc | #inscrever            inscrição (foto + ficha preenchida na descrição)
//   #tirar | #sortear             cada pessoa faz o seu sorteio (só depois da data do banco)
//   #amigo                        reenvia no PV quem você tirou
//   #pnatal | #pano               presente enviado ao amigo (foto/vídeo + texto + comando) -> vai para o check-in
//   #cnatal                       mensagem de Natal do dia da dinâmica (foto/vídeo + texto) -> vai para o check-in
//   #desistir                     sai da lista (antes do sorteio)
//   #amigosecreto | #asr          regras
//   #ascomandos | #asc            comandos
//   ADM: #aslista, #aspresentes, #asmensagens, #anatal, #asdata <natal|ano> dd/mm/aaaa hh:mm, #asreset <natal|ano> confirmar

import { CONFIG, EVENTOS, GRUPOS_PERMITIDOS } from './config.js';
import {
    lerMensagem, temComando, resolverEvento, lerComandoFicha, lerComandoPresente,
    ehAdmin, extractDigits, resolverUsuario,
} from './utils.js';
import { garantirTabelas } from './dados.js';
import { tratarInscricao, tratarDesistir } from './inscricao.js';
import { enviarFicha, mostrarListaAtualizada } from './listas.js';
import { tratarSorteio, tratarData } from './sorteio.js';
import { tratarAmigo } from './revelar.js';
import { tratarPresente, tratarListaPresentes } from './presentes.js';
import { tratarMensagemNatal, tratarListaMensagens } from './mensagemNatal.js';
import { tratarAvisoNatal } from './avisoNatal.js';
import { mostrarRegras, mostrarComandos } from './regras.js';
import { tratarLimpeza } from './limpeza.js';

// Entrada para o messageHandler.js.
// Aceita jid/userId opcionais; o número real é resolvido dentro do roteador.
export async function handleAmigoSecreto(sock, message, content, from, ownerNumbers = [], jid, userId) {
    jid = jid || message.key?.participant || message.key?.remoteJid;
    userId = userId || extractDigits(String(jid || ''));
    return tratarAmigoSecreto(sock, message, from, jid, userId, content, ownerNumbers);
}

export async function tratarAmigoSecreto(sock, message, from, jid, userId, content, ownerNumbers = []) {
    if (!CONFIG.ATIVA) return false;
    if (!String(from).endsWith('@g.us')) return false;

    const { img, texto, ctx } = lerMensagem(message, content);
    if (!texto.includes('#')) return false;

    const tem = (...cmds) => cmds.some((c) => temComando(texto, c));
    const ficha = lerComandoFicha(texto);
    const presente = lerComandoPresente(texto);

    const ehInsc = tem('insc', 'inscrever');
    const ehFicha = !ehInsc && ficha.ok;         // foto com a ficha preenchida é inscrição, não pedido de ficha
    const ehPresente = !ehInsc && presente.ok;   // foto/vídeo do presente + #pnatal
    const ehMsgNatal = !ehInsc && tem('cnatal'); // foto/vídeo + texto da mensagem de Natal (dia da dinâmica)
    const ehAvisoNatal = tem('anatal');          // ADM: aviso da dinâmica marcando os inscritos
    const ehAmigo = tem('amigo');
    const ehDesistir = tem('desistir');
    const ehRegras = tem('amigosecreto', 'asr');
    const ehComandos = tem('ascomandos', 'asc');
    const ehLista = tem('aslista');
    const ehListaPresentes = tem('aspresentes');
    const ehListaMensagens = tem('asmensagens');
    const ehSorteio = tem('tirar', 'sortear', 'sortearnatal', 'sortearano', 'sortearanonovo', 'tirarnatal', 'tirarano', 'sn', 'sa');
    const ehData = tem('asdata');
    const ehReset = tem('asreset');

    const ehComando =
        ehInsc || ehFicha || ehPresente || ehMsgNatal || ehAvisoNatal || ehAmigo || ehDesistir || ehRegras || ehComandos ||
        ehLista || ehListaPresentes || ehListaMensagens || ehSorteio || ehData || ehReset;
    if (!ehComando) return false;

    if (CONFIG.SOMENTE_GRUPOS_PERMITIDOS && !GRUPOS_PERMITIDOS.includes(from)) return false;

    try {
        await garantirTabelas();

        // converte LID -> número real (o mesmo user_id da damas_dc_wallets).
        // O jid original (LID) continua sendo usado para marcar a pessoa com @.
        const real = await resolverUsuario(sock, from, message, jid);
        console.log('[amigosecreto] DEBUG id:', {
            jid,
            userIdRecebido: userId,
            participantPn: message.key?.participantPn,
            participantAlt: message.key?.participantAlt,
            resolvido: real,
        });
        userId = real.userId || userId;
        message.__jidPv = real.jidPv || null;

        if (ehInsc) { await tratarInscricao(sock, message, from, jid, userId, img, texto); return true; }

        if (ehPresente) {
            await tratarPresente(sock, message, from, jid, userId, img, texto, ctx, presente.chave);
            return true;
        }

        if (ehMsgNatal) {
            await tratarMensagemNatal(sock, message, from, jid, userId, img, texto, ctx);
            return true;
        }

        if (ehAvisoNatal) {
            await tratarAvisoNatal(sock, message, from, jid, userId, ownerNumbers);
            return true;
        }

        if (ehFicha) {
            let chave = ficha.chave;
            if (chave) {
                if (!EVENTOS[chave]?.ativo) {
                    await sock.sendMessage(from, { text: `🚫 O ${EVENTOS[chave].nome} não está ativo.` }, { quoted: message });
                    return true;
                }
            } else {
                const r = resolverEvento(texto);
                if (r.erro) {
                    await sock.sendMessage(from, { text: r.erro }, { quoted: message });
                    return true;
                }
                chave = r.chave;
            }
            await enviarFicha(sock, from, chave);
            return true;
        }

        if (ehSorteio) { await tratarSorteio(sock, message, from, jid, userId, texto); return true; }
        if (ehAmigo) { await tratarAmigo(sock, message, from, jid, userId, texto); return true; }
        if (ehDesistir) { await tratarDesistir(sock, message, from, jid, userId, texto); return true; }
        if (ehRegras) { await mostrarRegras(sock, from, message); return true; }
        if (ehComandos) { await mostrarComandos(sock, from, message); return true; }
        if (ehData) { await tratarData(sock, message, from, jid, userId, texto, ownerNumbers); return true; }
        if (ehReset) { await tratarLimpeza(sock, message, from, jid, userId, texto, ownerNumbers); return true; }
        if (ehListaPresentes) {
            await tratarListaPresentes(sock, message, from, jid, userId, texto, ownerNumbers);
            return true;
        }
        if (ehListaMensagens) {
            await tratarListaMensagens(sock, message, from, jid, userId, texto, ownerNumbers);
            return true;
        }

        if (ehLista) {
            if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
                await sock.sendMessage(from, { text: '🚫 Só ADM pode forçar o envio da lista.' }, { quoted: message });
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