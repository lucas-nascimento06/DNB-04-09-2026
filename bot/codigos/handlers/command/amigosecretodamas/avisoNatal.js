// bot/codigos/handlers/command/amigosecretodamas/avisoNatal.js
// #anatal (ADM) -> aviso da grande dinâmica, marcando todos os inscritos do Natal.

import { ehAdmin, formatarData } from './utils.js';
import { listarParticipantes, obterEvento, garantirTabelas } from './dados.js';

const CHAVE = 'natal';

export async function tratarAvisoNatal(sock, message, from, jid, userId, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    await garantirTabelas();
    const ev = await obterEvento(CHAVE);
    const participantes = await listarParticipantes(from, CHAVE);
    if (!participantes.length) return reply('🤔 Ainda não há inscritos no amigo secreto de Natal para marcar.');

    // marca todos os inscritos ("@numero" precisa ser igual à parte antes do "@" do jid)
    const mentions = [];
    const marcas = participantes.map((p) => {
        if (p.jid) { mentions.push(p.jid); return `@${p.jid.split('@')[0]}`; }
        return `@${p.userId}`;
    });

    // dia e hora vêm da dataTroca do config.js (Fortaleza)
    const dia = new Date(ev.dataTroca).toLocaleDateString('pt-BR', {
        day: '2-digit', timeZone: 'America/Fortaleza',
    });
    const hora = formatarData(ev.dataTroca).split(' às ')[1];

    const texto =
`🎅🎄❤️ *AMIGO SECRETO DAMAS DA NIGHT* 🎅🎄❤️

🚨 *ATENÇÃO, PARTICIPANTES!* 🚨

📅 *Hoje* é o dia da dinâmica! Todos os participantes devem estar *presentes no grupo* às *${hora} da noite*.

🎅 *DIA ${dia} – GRANDE DINÂMICA NO GRUPO*

• Os participantes tentarão descobrir quem é seu amigo secreto por meio das pistas recebidas.
• Teremos o momento da revelação dos amigos secretos.
• E finalmente a entrega dos presentes!

❤️ *NOSSO PRESENTE SERÁ DIFERENTE!*

Nosso presente será preparado com carinho e criatividade: poderá ser um vídeo, uma colagem de fotos, uma mensagem especial ou uma homenagem cheia de afeto.

A ideia é oferecer algo que acolha, emocione, faça sorrir e demonstre o quanto cada pessoa é especial.

*Porque o Natal também é isso:* tornar o nosso grupo mais humano, fortalecer os laços de amizade e lembrar que muitas vezes o presente mais bonito é fazer alguém se sentir querido, lembrado e acolhido. 🥰❤️

🎄 *Para entregar sua mensagem:* foto ou vídeo + texto + *#cnatal*

👥 *PARTICIPANTES (${participantes.length}):*
${marcas.map((m, i) => `🎁 ${String(i + 1).padStart(2, '0')}. ${m}`).join('\n')}

🎁 ━━━━ ♡ ━━━━ 🎁
_Amigo Secreto • Damas da Night_`;

    return sock.sendMessage(from, { text: texto, mentions });
}