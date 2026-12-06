// confissoesHandler.js - Mensagem anônima do amigo secreto:
// usuário manda no privado (texto OU foto com legenda) → bot posta no grupo → pede pro usuário apagar a mensagem dele
import pool from '../../../../db.js';
import { Jimp } from 'jimp';
import { downloadMediaMessage } from '@whiskeysockets/baileys';

// grupo que recebe as mensagens anônimas
const GROUP_ID = '120363432339775489@g.us';

const CABECALHO =
`🎄🎁 *MENSAGEM ANÔNIMA DO AMIGO SECRETO* 🎅🤫✨`;

const PALAVRAS_BLOQUEADAS = [
    'buceta', 'puta', 'putinha', 'porra', 'caralho', 'viado', 'fake',
    'merda', 'foda', 'foder', 'fodase', 'foda-se', 'cu', 'cuzão',
    'vagabunda', 'vagabundo', 'prostituta', 'piranha', 'safada', 'safado',
    'desgraça', 'desgraçado', 'maldito', 'idiota', 'imbecil', 'otario',
    'otário', 'filhadaputa', 'filho da puta', 'fdp', 'arrombado',
    'arrombada', 'babaca', 'bosta', 'puta que pariu', 'cachorra',
    'cachorro', 'cadela', 'puto', 'putinho'
];

const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// só bloqueia a palavra inteira (assim "procurar" e "desculpa" passam)
const contemPalavraBloqueada = (texto) => {
    const alvo = normalizar(texto);
    return PALAVRAS_BLOQUEADAS.filter(p =>
        new RegExp(`(^|[^a-z0-9])${normalizar(p)}s?($|[^a-z0-9])`).test(alvo)
    );
};

// 📋 Poster enviado quando alguém manda "#poster" no grupo
const EXPLICACAO_FORMAS =
`🎄🎁 *MENSAGEM ANÔNIMA DO AMIGO SECRETO* 🎅🤫✨

🎄✍️ Mande uma mensagem para o seu amigo secreto, sem revelar quem você é! 📜❄️

*------------------------------*

⚡🎁 *COMO FAZER:*

1️⃣🎅 Chame o bot no *PV*
2️⃣📲 Na *primeira linha*, escreva só o *número* da pessoa
3️⃣💬 Logo abaixo, escreva a sua *mensagem*

📸 *Quer mandar uma foto?* Envie a foto e coloque o número e a mensagem na *legenda*!

*------------------------------*

📝🎄 *EXEMPLO:*

5521999999999
Sua mensagem aqui 🎁

*------------------------------*

🤫⛄ O bot posta no grupo *sem mostrar o seu nome*!

🗑️🎁 Depois, é só *apagar* a sua mensagem no PV.

🎁 #damasdanight #msgsecreta 🎄`;

// 📝 Ajuda quando o usuário manda só o número, sem mensagem
const AJUDA_MODO_RAPIDO =
`⚡ *Como enviar:*

Mande só o número na primeira linha e a mensagem logo abaixo:

5521999999999
Sua mensagem aqui 🎁

📸 Com foto: envie a foto e coloque isso na *legenda*.`;

// Procura um número de telefone no texto.
// Aceita com ou sem +55, com ou sem espaços/parênteses/traço, ou só DDD + número.
function extrairNumero(texto) {
    const candidatos = texto.match(/\+?[\d][\d\s().-]{7,}\d/g) || [];

    for (const candidato of candidatos) {
        let numero = candidato.replace(/\D/g, '').replace(/^0+/, '');
        if (numero.length === 10 || numero.length === 11) numero = '55' + numero;
        if (numero.length >= 12 && numero.length <= 13 && numero.startsWith('55')) return numero;
    }
    return null;
}

// ⚡ O número pode estar na 1ª linha (mensagem embaixo) OU na última (mensagem em cima).
// Retorna null se nem a 1ª nem a última linha forem um número.
function parsearModoRapido(content) {
    const linhas = (content || '').trim().split('\n');

    // a linha inteira precisa parecer um telefone (não só conter um)
    const ehLinhaTelefone = (l) => /^\+?\d[\d\s().-]{7,}\d$/.test(l.trim());

    const limpar = (arr) => arr.join('\n').replace(/\n{3,}/g, '\n\n').trim();

    // 1) número no começo
    if (ehLinhaTelefone(linhas[0])) {
        const numero = extrairNumero(linhas[0]);
        if (numero) return { numero, mensagem: limpar(linhas.slice(1)) };
    }

    // 2) número no fim
    const ultima = linhas[linhas.length - 1];
    if (linhas.length > 1 && ehLinhaTelefone(ultima)) {
        const numero = extrairNumero(ultima);
        if (numero) return { numero, mensagem: limpar(linhas.slice(0, -1)) };
    }

    return null;
}

function montarTextoGrupo(mensagem, numero) {
    const destino = numero ? `\n\n📌 *Para:* @${numero}` : '';
    return `${CABECALHO}\n\n*MENSAGEM:*\n✉️ ${mensagem}${destino}\n\n🕵️‍♂️🎁 *Será que você descobre quem é o seu amigo secreto?* 🎄✨`;
}

// 📸 Pega a imagem da mensagem (se houver)
function obterImageMessage(message) {
    const m = message?.message;
    return m?.imageMessage
        || m?.ephemeralMessage?.message?.imageMessage
        || m?.viewOnceMessage?.message?.imageMessage
        || null;
}

/**
 * Gera thumbnail (mesmo modo do código de boas-vindas, via Jimp — funciona no Termux)
 */
async function gerarThumbnail(buffer, size = 256) {
    try {
        const image = await Jimp.read(buffer);
        await image.resize({ w: size, h: size });
        return await image.getBuffer('image/png');
    } catch (err) {
        console.error('Erro ao gerar thumbnail:', err);
        return null;
    }
}

/**
 * Envia imagem com thumbnail (se falhar, envia só o texto)
 */
async function sendImageWithThumbnail(sock, jid, imageBuffer, caption, mentions = []) {
    try {
        let thumb = null;
        try {
            thumb = await gerarThumbnail(imageBuffer, 256);
        } catch (thumbErr) {
            console.warn('⚠️ Não foi possível gerar thumbnail, continuando sem ele:', thumbErr.message);
        }

        const messageOptions = { image: imageBuffer, caption, mentions };
        if (thumb) messageOptions.jpegThumbnail = thumb;

        const mensagem = await sock.sendMessage(jid, messageOptions);
        console.log('✅ Imagem enviada' + (thumb ? ' com thumbnail' : ' sem thumbnail'));
        return mensagem;
    } catch (err) {
        console.error('❌ Erro ao enviar imagem:', err.message);
        try {
            const mensagem = await sock.sendMessage(jid, { text: caption, mentions });
            console.log('✅ Enviado como texto (fallback)');
            return mensagem;
        } catch (fallbackErr) {
            console.error('❌ Erro no fallback:', fallbackErr.message);
            return null;
        }
    }
}

class ConfissoesHandler {

    async initDatabase() {
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS confissoes (
                    id SERIAL PRIMARY KEY,
                    user_id VARCHAR(100) NOT NULL,
                    content TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )`);
            console.log('✅ Tabela de mensagens anônimas criada/verificada');
        } catch (error) {
            console.error('❌ Erro ao criar tabela:', error);
        }
    }

    // 📮 Mensagem vinda do GRUPO: responde ao "#poster" com o passo a passo
    async handleGroupMessage(sock, message, from, userId, content) {
        if (content.trim().toLowerCase() !== '#poster') return false;

        try {
            await sock.sendMessage(from, { text: EXPLICACAO_FORMAS });
            return true;
        } catch (error) {
            console.error('❌ Erro ao enviar poster:', error);
            return false;
        }
    }

    // 💌 Mensagem vinda do PRIVADO: texto OU foto com legenda (número no começo ou no fim)
    async handlePrivateMessage(sock, message, from, userId, content) {
        try {
            const imageMessage = obterImageMessage(message);

            // O texto vem da legenda quando for foto
            const texto = imageMessage ? (imageMessage.caption || content || '') : content;

            const rapido = parsearModoRapido(texto);
            if (!rapido) return false;

            if (!rapido.mensagem) {
                await sock.sendMessage(from, {
                    text: '❌ *Faltou a mensagem!*\n\n' + AJUDA_MODO_RAPIDO
                });
                return true;
            }

            // 📸 Baixa a foto enviada pelo usuário
            let imageBuffer = null;
            if (imageMessage) {
                try {
                    imageBuffer = await downloadMediaMessage(
                        message,
                        'buffer',
                        {},
                        { reuploadRequest: sock.updateMediaMessage }
                    );
                    if (!imageBuffer || imageBuffer.length === 0) throw new Error('Buffer vazio');
                    console.log(`📸 Foto baixada: ${(imageBuffer.length / 1024).toFixed(2)} KB`);
                } catch (err) {
                    console.error('❌ Erro ao baixar foto:', err.message);
                    await sock.sendMessage(from, {
                        text: '❌ Não consegui baixar sua foto. Tente enviar de novo!'
                    });
                    return true;
                }
            }

            return await this.publicar(sock, from, userId, rapido.numero, rapido.mensagem, imageBuffer);

        } catch (error) {
            console.error('❌ Erro ao processar mensagem anônima:', error);
            await sock.sendMessage(from, { text: '❌ Erro ao enviar sua mensagem. Tente novamente!' });
            return false;
        }
    }

    // 🚀 Valida, posta no grupo (com ou sem foto) e orienta o usuário a apagar a própria mensagem
    async publicar(sock, from, userId, numero, mensagem, imageBuffer = null) {
        if (contemPalavraBloqueada(mensagem).length) {
            await sock.sendMessage(from, {
                text: '🚫 *Mensagem rejeitada!*\n\nEla contém palavras que não são permitidas. 😔\n\n' +
                      '✏️ *Reescreva* sem palavrões ou ofensas e tente novamente! 💌'
            });
            return true;
        }

        const mentions = numero ? [`${numero}@s.whatsapp.net`] : [];
        const textoGrupo = montarTextoGrupo(mensagem, numero);

        const { rows } = await pool.query(
            'INSERT INTO confissoes (user_id, content) VALUES ($1, $2) RETURNING id',
            [userId, mensagem]
        );

        if (imageBuffer) {
            await sendImageWithThumbnail(sock, GROUP_ID, imageBuffer, textoGrupo, mentions);
        } else {
            await sock.sendMessage(GROUP_ID, { text: textoGrupo, mentions });
        }

        await pool.query('DELETE FROM confissoes WHERE id = $1', [rows[0].id]);

        await sock.sendMessage(from, { text: '✅ *Mensagem enviada anonimamente!* 🤫💌' });

        await sock.sendMessage(from, {
            text: '🗑️ *Apague sua mensagem aqui:*\n\n' +
                  'Eu não consigo apagar a mensagem que você me enviou.\n\n' +
                  '👉 Segure a mensagem → *Apagar*'
        });

        console.log('✅ Mensagem anônima postada no grupo' + (imageBuffer ? ' (com foto)' : ''));
        return true;
    }
}

export default new ConfissoesHandler();