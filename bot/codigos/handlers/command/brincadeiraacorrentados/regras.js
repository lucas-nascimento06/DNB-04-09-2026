// bot/codigos/handlers/command/brincadeiraacorrentados/regras.js
// #acorrentados | #ac -> regras | #acomandos | #acc -> comandos | #ficha -> ficha de inscrição pronta para copiar
// (#acorrentados COM foto/vídeo não mostra regras: vira check-in do dia, tratado no index.js)

import { CONFIG } from './config.js';

// Atenção: o bot lê a linha NOME. Não troque esse nome.
const FICHA =
`╭━━━ 🔒 ⫘⫘⫘ 🔑 ━━━╮
👏🍻 *DﾑMﾑS* 💃🔥 *Dﾑ* *NIGӇԵ* 🍾🍸
╰━━━ 🔑 ⫘⫘⫘ 🔒 ━━━╯
⛓️ 🔐 ⛓️
🔥 *FICHA DE INSCRIÇÃO* 🔥
🔒 *BRINCADEIRA DOS ACORRENTADOS* 🔒
💰 *Você precisa ter no mínimo ${CONFIG.DC_MINIMO} DCs para realizar sua inscrição.*
╭━━━━━━━━━━━━━━━━━━╮

📸 *FOTO OU VÍDEO:*
⚠️ Envie junto com a ficha (obrigatório).

👤 *NOME*:

╰━━━━━━━━━━━━━━━━━━╯
⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘
🔐 *ACORRENTADOS* 🔐
⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘
#Entrar 🔑
#DamasDaNight ✨`;

export function textoRegras() {
    return `${FICHA}

━━━━━━━━━━━━━━━━

⛓️ *BRINCADEIRA DOS ACORRENTADOS* ⛓️

📸 *1. COMO SE INSCREVER*

Envie uma *foto ou vídeo* e, na descrição, preencha a ficha acima (Nome).
⚠️ *Foto e nome são OBRIGATÓRIOS!* Sem um dos dois, a inscrição não é aceita.
*No final da descrição, digite o comando #entrar.*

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

Durante a brincadeira, o ADM posta desafios. Ao longo do dia, mostre o andamento enviando *foto ou vídeo + texto + #acorrentados* (check-in). Para *cumprir* o desafio, envie a postagem final com *foto ou vídeo + texto + #c*.

⚠️ O check-in *não* conta como desafio cumprido. Só o *#c* conta!

📌 *RESUMINDO*

📸 Para se inscrever: foto + ficha + #entrar
⛓️ Para pedir alguém: pedido + @pessoa + #pedido
💖 Para aceitar: #aceito
📌 Para mostrar o andamento do dia: foto/vídeo + texto + #acorrentados
🎯 Para cumprir o desafio: foto/vídeo + texto + #c
📋 Para ver a lista: #inscritos
📝 Para pegar a ficha: #ficha`;
}

export async function mostrarRegras(sock, from, message) {
    await sock.sendMessage(from, { text: textoRegras() }, { quoted: message });
}

export function textoComandos() {
    return `⛓️ *COMANDOS DOS ACORRENTADOS* ⛓️

📝 *#ficha* — receber a ficha de inscrição pronta para copiar
📸 *#entrar* (ou *#ne*) — se inscrever (foto/vídeo + ficha + #entrar | mín. ${CONFIG.DC_MINIMO} DCs)
⛓️ *#pedido* (ou *#np*) — pedir para ficar acorrentado(a) (foto/vídeo + texto + @pessoa)
💖 *#aceito* (ou *#na*) — aceitar um pedido
📌 *#acorrentados* — check-in do dia (foto/vídeo + texto). Não conta como desafio cumprido
🎯 *#c* (ou *#cumpri*) — cumprir o desafio (foto/vídeo + texto)

📋 *#inscritos* (ou *#ni*) — lista dos participantes e das duplas
ℹ️ *#ac* — regras | *#acomandos* (ou *#acc*) — esta lista

📌 Marque apenas 1 pessoa por pedido. A corrente dura ${CONFIG.DIAS_ACORRENTADOS} dias.`;
}

export async function mostrarComandos(sock, from, message) {
    await sock.sendMessage(from, { text: textoComandos() }, { quoted: message });
}

// ===================== FICHA (comando #ficha) =====================
export function textoFicha() {
    return FICHA;
}

export async function mostrarFicha(sock, from, message) {
    await sock.sendMessage(from, { text: textoFicha() }, { quoted: message });
}