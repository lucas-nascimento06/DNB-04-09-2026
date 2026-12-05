// bot/codigos/handlers/command/amigosecretodamas/regras.js
// #amigosecreto | #asr -> regras | #ascomandos | #asc -> comandos

import { CONFIG, EVENTOS } from './config.js';
import { formatarData } from './utils.js';

const CABECALHO =
`╔═════ஜ۩۞۩ஜ════╗
👏🍻 *DﾑMﾑS 💃🔥 Dﾑ NIGӇԵ*💃🎶🍾🍸
╚═════ஜ۩۞۩ஜ════╝`;

function blocoEventos() {
    return Object.values(EVENTOS)
        .filter((e) => e.ativo)
        .map(
            (e) =>
                `${e.emoji} *${e.nome}*\n` +
                `   📅 Inscrições até: ${formatarData(e.inscricaoAte)}\n` +
                `   🎅 Troca dos presentes: ${formatarData(e.dataTroca)}`
        )
        .join('\n\n');
}

export function textoRegras() {
    return `${CABECALHO}

🎁 *AMIGO SECRETO DAMAS DA NIGHT* 🎁

${blocoEventos()}

📸 *1. COMO SE INSCREVER*

Digite *#las*, copie a lista, escreva seu *nome* na linha vazia e envie junto com uma *foto*. O comando já vem pronto no final da lista.
Se os dois amigos secretos estiverem abertos, o final da lista já traz *natal* ou *ano*.
💰 Atenção: para participar você precisa ter pelo menos ${CONFIG.DC_MINIMO} DCs.

📋 *2. LISTA*

A cada inscrição o bot atualiza e fixa a lista dos inscritos no grupo.

🎲 *3. SORTEIO*

Na data do sorteio, cada pessoa digita *#tirar* (ou *#sortear*). O bot faz um suspense e descobre quem você tirou. Antes da data, ele avisa para aguardar.

🤫 *4. DESCOBRINDO SEU AMIGO*

O bot manda no seu *PV* a foto, o nome e o @ de quem você tirou. Para rever depois, digite *#amigo*. Não conte para ninguém!

📌 *RESUMINDO*

📸 Para se inscrever: copie a lista (#las) + nome + foto
🎲 Para tirar seu amigo: #tirar (na data do sorteio)
🤫 Para rever quem você tirou: #amigo
👋 Para sair (antes do sorteio): #desistir`;
}

export async function mostrarRegras(sock, from, message) {
    await sock.sendMessage(from, { text: textoRegras() }, { quoted: message });
}

export function textoComandos() {
    return `🎁 *COMANDOS DO AMIGO SECRETO* 🎁

📸 *#insc* (ou *#inscrever*) — se inscrever (já vem pronto no fim da lista do *#las* | mín. ${CONFIG.DC_MINIMO} DCs)
🎲 *#tirar* (ou *#sortear*) — descobrir quem você tirou (só na data do sorteio)
🤫 *#amigo* — rever no PV quem você tirou
👋 *#desistir* — sair da lista (só antes do sorteio)
ℹ️ *#amigosecreto* (ou *#asr*) — regras | *#ascomandos* (ou *#asc*) — esta lista

👑 *Só ADM:*
📋 *#las* (ou *#listaamigosecreto*) — envia e fixa a lista de inscritos
📅 *#asdata natal 20/12/2026 20:00* — define a data do sorteio
🧹 *#asreset natal confirmar* — zera um amigo secreto

📌 Com os dois abertos, escreva *natal* ou *ano* junto do comando. Exemplo: _#tirar ano_`;
}

export async function mostrarComandos(sock, from, message) {
    await sock.sendMessage(from, { text: textoComandos() }, { quoted: message });
}