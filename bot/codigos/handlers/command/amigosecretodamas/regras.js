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
                `   🎅 Dinâmica e troca dos presentes: ${formatarData(e.dataTroca)}`
        )
        .join('\n\n');
}

const PROGRAMACAO =
`📅 *PROGRAMAÇÃO*

🎄 *DIA 20 E 21* – INSCRIÇÕES
- Inscrições abertas até 21/12 às 19h.
- Explicação de como funcionará a brincadeira.

🎁 *DIA 21* – SORTEIO
- A partir das 19h, digite *#sn* para descobrir quem você tirou.
- Reforço das explicações e orientações sobre a dinâmica.

💌 *DIA 22* – MENSAGENS ANÔNIMAS
- Momento de enviar mensagens anônimas para o amigo secreto:
👉 https://www.damasdanight.top/

🎅 *DIA 23 – GRANDE DINÂMICA NO GRUPO, ÀS 21H EXATAMENTE*
- Os participantes tentarão descobrir quem é seu amigo secreto por meio das pistas recebidas.
- Teremos o momento da revelação dos amigos secretos.
- E finalmente a entrega dos presentes!

❤️ *NOSSO PRESENTE SERÁ DIFERENTE!*
Nosso presente será preparado com carinho e criatividade: poderá ser um vídeo, uma colagem de fotos, uma mensagem especial ou uma homenagem cheia de afeto.

A ideia é oferecer algo que acolha, emocione, faça sorrir e demonstre o quanto cada pessoa é especial.

*Porque o Natal também é isso:* tornar o nosso grupo mais humano, fortalecer os laços de amizade e lembrar que muitas vezes o presente mais bonito é fazer alguém se sentir querido, lembrado e acolhido. 🥰❤️`;

export async function textoRegras() {
    return `${CABECALHO}

🎅🎄❤️ *AMIGO SECRETO DAMAS DA NIGHT* 🎅🎄❤️

${await blocoEventos()}

${PROGRAMACAO}

━━━━━━━━━━━━━━━━━━

📸 *1. COMO SE INSCREVER*

Digite *#lasnatal* (ou *#las natal*, *#lnatal*, *#ln*) para receber a ficha. Copie, escreva seu *nome* depois de *NOME:* e envie junto com uma *foto*. O comando de inscrição já vem pronto no final da ficha.
💰 Atenção: para participar você precisa ter pelo menos ${CONFIG.DC_MINIMO} DCs.

📋 *2. LISTA*

A cada inscrição o bot apaga a lista antiga, envia a lista atualizada dos inscritos e fixa no grupo.

🎲 *3. SORTEIO*

A partir das 19h do dia 21/12, cada pessoa digita *#tirar* (ou *#sortear*, ou *#sn*). O bot faz um suspense e descobre quem você tirou. Antes do horário, ele avisa para aguardar.

🤫 *4. DESCOBRINDO SEU AMIGO*

O bot manda no seu *PV* a foto, o nome e o @ de quem você tirou. Para rever depois, digite *#amigo*. Não conte para ninguém!

🎁 *5. ENVIANDO O PRESENTE*

Prepare seu presente com carinho: pode ser um vídeo, uma colagem de fotos ou uma mensagem especial. Envie a *foto ou vídeo*, *marque com @ somente quem você tirou*, escreva uma mensagem e, no final, coloque *#pnatal* (no Ano Novo, *#pano*). Sem isso o bot não registra. O presente vai para a sala de *check-in*, onde fica fixada a lista de quem já enviou e de quem ainda está pendente.

🎄 *6. MENSAGEM DE NATAL (DIA DA DINÂMICA)*

No dia da dinâmica (23/12), entregue sua mensagem de Natal: envie uma *foto ou vídeo* com o *texto* na descrição, *marque com @ somente quem você tirou* e coloque *#cnatal*. Só texto, só foto ou só vídeo *não é aceito*. A mensagem fica registrada na sala de *check-in*.

📌 *RESUMINDO*

📸 Para se inscrever: #lasnatal → copie a ficha + nome + foto
🎲 Para tirar seu amigo: #tirar ou #sn (dia 21, a partir das 19h)
🤫 Para rever quem você tirou: #amigo
🎁 Para enviar o presente: foto/vídeo + @amigo + mensagem + #pnatal
🎄 Para entregar a mensagem de Natal: foto/vídeo + texto + @amigo + #cnatal
👋 Para sair (antes do sorteio): #desistir`;
}

export async function mostrarRegras(sock, from, message) {
    await sock.sendMessage(from, { text: await textoRegras() }, { quoted: message });
}

export function textoComandos() {
    return `🎁 *COMANDOS DO AMIGO SECRETO* 🎁

📋 *#lasnatal* (ou *#las natal*, *#lnatal*, *#ln*) — recebe a ficha de inscrição (o *#insc* já vem nela | mín. ${CONFIG.DC_MINIMO} DCs)
🎲 *#tirar* (ou *#sortear*, *#sn*) — descobrir quem você tirou (dia 21, a partir das 19h)
🤫 *#amigo* — rever no PV quem você tirou
🎁 *#pnatal* — foto/vídeo + @amigo + mensagem, com o comando no final
🎄 *#cnatal* — no dia 23: foto/vídeo + texto + @amigo com a sua mensagem de Natal (só texto, só foto ou só vídeo não vale)
👋 *#desistir* — sair da lista (só antes do sorteio)
ℹ️ *#amigosecreto* (ou *#asr*) — regras | *#ascomandos* (ou *#asc*) — esta lista

👑 *Só ADM:*
📋 *#aslista natal* — reenvia, fixa e atualiza a lista de inscritos
🎁 *#aspresentes natal* — reenvia e fixa a lista de presentes no check-in
🎄 *#asmensagens natal* — reenvia e fixa a lista das mensagens de Natal no check-in
📢 *#anatal* — aviso da dinâmica do dia 23 marcando todos os inscritos
📅 *#asdata natal 21/12/2026 19:00* — define a data em que o sorteio libera
🧹 *#asreset natal confirmar* — zera um amigo secreto

📌 Para o Ano Novo, use *ano* no lugar de *natal*. Exemplo: _#lasano_ | _#tirar ano_ | _#pano_`;
}

export async function mostrarComandos(sock, from, message) {
    await sock.sendMessage(from, { text: textoComandos() }, { quoted: message });
}