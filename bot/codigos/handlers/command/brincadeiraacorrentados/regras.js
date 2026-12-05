// bot/codigos/handlers/command/brincadeiraacorrentados/regras.js
// #acorrentados | #ac -> regras | #acomandos | #acc -> comandos

import { CONFIG } from './config.js';

const CABECALHO =
`╔═════ஜ۩۞۩ஜ════╗
👏🍻 *DﾑMﾑS 💃🔥 Dﾑ NIGӇԵ*💃🎶🍾🍸
╚═════ஜ۩۞۩ஜ════╝`;

export function textoRegras() {
    return `${CABECALHO}

⛓️ *BRINCADEIRA DOS ACORRENTADOS* ⛓️

📸 *1. COMO SE INSCREVER*

Envie uma *foto ou vídeo* e, na descrição, digite apenas o comando *#entrar*.
💰 Atenção: para participar você precisa ter pelo menos ${CONFIG.DC_MINIMO} DCs.

⛓️ *2. COMO PEDIR PARA FICAR ACORRENTADO(A)*

✍️ Envie uma *foto ou vídeo*, escreva seu pedido, marque a pessoa usando o @ e no final coloque o comando *#pedido*.

##################
Exemplo:

*@Maria* quer ficar acorrentada comigo? 😈

*#pedido*

##################

🤖 O bot marca a pessoa para ela poder responder. O pedido vale por 24 horas.

💖 *3. COMO ACEITAR*

Se você aceitar, basta responder no grupo com o comando *#aceito*.

🔗 *4. E PRONTO!*

Os dois ficam acorrentados por *${CONFIG.DIAS_ACORRENTADOS} dias* vivendo altas aventuras! Quando o tempo acabar, o bot avisa e vocês estão livres.

🎯 *5. DESAFIOS*

Durante a brincadeira, o ADM posta desafios. Cada pessoa da dupla envia uma foto ou vídeo com texto e termina com *#c*.

📌 *RESUMINDO*

📸 Para se inscrever: foto + #entrar
⛓️ Para pedir alguém: pedido + @pessoa + #pedido
💖 Para aceitar: #aceito
🎯 Para cumprir o desafio: foto/vídeo + texto + #c
📋 Para ver a lista: #inscritos`;
}

export async function mostrarRegras(sock, from, message) {
    await sock.sendMessage(from, { text: textoRegras() }, { quoted: message });
}

export function textoComandos() {
    return `⛓️ *COMANDOS DOS ACORRENTADOS* ⛓️

📸 *#entrar* (ou *#ne*) — se inscrever (foto/vídeo + #entrar | mín. ${CONFIG.DC_MINIMO} DCs)
⛓️ *#pedido* (ou *#np*) — pedir para ficar acorrentado(a) (foto/vídeo + texto + @pessoa)
💖 *#aceito* (ou *#na*) — aceitar um pedido
🎯 *#c* (ou *#cumpri*) — cumprir o desafio (foto/vídeo + texto)

📋 *#inscritos* (ou *#ni*) — lista dos participantes e das duplas
ℹ️ *#acorrentados* (ou *#ac*) — regras | *#acomandos* (ou *#acc*) — esta lista

📌 Marque apenas 1 pessoa por pedido. A corrente dura ${CONFIG.DIAS_ACORRENTADOS} dias.`;
}

export async function mostrarComandos(sock, from, message) {
    await sock.sendMessage(from, { text: textoComandos() }, { quoted: message });
}
