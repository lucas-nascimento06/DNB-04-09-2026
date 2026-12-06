// bot/codigos/handlers/command/amigosecretodamas/regras.js
// #amigosecreto | #asr -> regras | #ascomandos | #asc -> comandos

import { CONFIG, EVENTOS } from './config.js';
import { formatarData } from './utils.js';
import { obterEvento, garantirTabelas } from './dados.js';

const CABECALHO =
`╔═════ஜ۩۞۩ஜ════╗
👏🍻 *DﾑMﾑS 💃🔥 Dﾑ NIGӇԵ*💃🎶🍾🍸
╚═════ஜ۩۞۩ஜ════╝`;

// datas vindas do banco (config.js só como reserva)
async function blocoEventos() {
    await garantirTabelas();
    const chaves = Object.keys(EVENTOS).filter((c) => EVENTOS[c].ativo);
    const eventos = await Promise.all(chaves.map((c) => obterEvento(c)));
    return eventos
        .map(
            (e) =>
                `${e.emoji} *${e.nome}*\n` +
                `   📅 Inscrições até: ${formatarData(e.inscricaoAte)}\n` +
                `   🎅 Troca dos presentes: ${formatarData(e.dataTroca)}`
        )
        .join('\n\n');
}

export async function textoRegras() {
    return `${CABECALHO}

🎁 *AMIGO SECRETO DAMAS DA NIGHT* 🎁

${await blocoEventos()}

📸 *1. COMO SE INSCREVER*

Digite *#lasnatal* (ou *#las natal*, *#lnatal*, *#ln*) para receber a ficha. Copie, escreva seu *nome* depois de *NOME:* e envie junto com uma *foto*. O comando de inscrição já vem pronto no final da ficha.
💰 Atenção: para participar você precisa ter pelo menos ${CONFIG.DC_MINIMO} DCs.

📋 *2. LISTA*

A cada inscrição o bot apaga a lista antiga, envia a lista atualizada dos inscritos e fixa no grupo.

🎲 *3. SORTEIO*

Na data do sorteio, cada pessoa digita *#tirar* (ou *#sortear*). O bot faz um suspense e descobre quem você tirou. Antes da data, ele avisa para aguardar.

🤫 *4. DESCOBRINDO SEU AMIGO*

O bot manda no seu *PV* a foto, o nome e o @ de quem você tirou. Para rever depois, digite *#amigo*. Não conte para ninguém!

🎁 *5. ENVIANDO O PRESENTE*

Envie uma *foto ou vídeo* do presente, *marque com @ somente quem você tirou*, escreva uma mensagem e, no final, coloque *#pnatal* (no Ano Novo, *#pano*). Sem isso o bot não registra. O presente vai para a sala de *check-in*, onde fica fixada a lista de quem já enviou e de quem ainda está pendente.

📌 *RESUMINDO*

📸 Para se inscrever: #lasnatal → copie a ficha + nome + foto
🎲 Para tirar seu amigo: #tirar (na data do sorteio)
🤫 Para rever quem você tirou: #amigo
🎁 Para enviar o presente: foto/vídeo + @amigo + mensagem + #pnatal
👋 Para sair (antes do sorteio): #desistir`;
}

export async function mostrarRegras(sock, from, message) {
    await sock.sendMessage(from, { text: await textoRegras() }, { quoted: message });
}

export function textoComandos() {
    return `🎁 *COMANDOS DO AMIGO SECRETO* 🎁

📋 *#lasnatal* (ou *#las natal*, *#lnatal*, *#ln*) — recebe a ficha de inscrição (o *#insc* já vem nela | mín. ${CONFIG.DC_MINIMO} DCs)
🎲 *#tirar* (ou *#sortear*) — descobrir quem você tirou (só na data do sorteio)
🤫 *#amigo* — rever no PV quem você tirou
🎁 *#pnatal* — foto/vídeo + @amigo + mensagem, com o comando no final
👋 *#desistir* — sair da lista (só antes do sorteio)
ℹ️ *#amigosecreto* (ou *#asr*) — regras | *#ascomandos* (ou *#asc*) — esta lista

👑 *Só ADM:*
📋 *#aslista natal* — reenvia, fixa e atualiza a lista de inscritos
🎁 *#aspresentes natal* — reenvia e fixa a lista de presentes no check-in
📅 *#asdata natal 20/12/2026 20:00* — define a data do sorteio
🧹 *#asreset natal confirmar* — zera um amigo secreto

📌 Para o Ano Novo, use *ano* no lugar de *natal*. Exemplo: _#lasano_ | _#tirar ano_ | _#pano_`;
}

export async function mostrarComandos(sock, from, message) {
    await sock.sendMessage(from, { text: textoComandos() }, { quoted: message });
}