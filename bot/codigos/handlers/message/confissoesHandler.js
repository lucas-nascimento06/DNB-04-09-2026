// confissoesHandler.js - Mensagem anônima do amigo secreto:
// usuário manda no privado (número na 1ª linha + mensagem) → bot posta no grupo → pede pro usuário apagar a mensagem dele
import pool from '../../../../db.js';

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

*------------------------------*

📝🎄 *EXEMPLO:*

5585999999999
Sua mensagem aqui 🎁

*------------------------------*

🤫⛄ O bot posta no grupo *sem mostrar o seu nome*!

🗑️🎁 Depois, é só *apagar* a sua mensagem no PV.

🎁 #damasdanight #msgsecreta 🎄`;

// 📝 Ajuda quando o usuário manda só o número, sem mensagem
const AJUDA_MODO_RAPIDO =
`⚡ *Como enviar:*

Mande só o número na primeira linha e a mensagem logo abaixo:

5585999999999
Sua mensagem aqui 🎁`;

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

// ⚡ 1ª linha = só o número, o resto = mensagem.
// Retorna null se a 1ª linha não for um número.
function parsearModoRapido(content) {
    const linhas = content.trim().split('\n');
    const primeira = linhas[0].trim();

    // a linha inteira precisa parecer um telefone (não só conter um)
    if (!/^\+?\d[\d\s().-]{7,}\d$/.test(primeira)) return null;

    const numero = extrairNumero(primeira);
    if (!numero) return null;

    const mensagem = linhas
        .slice(1)
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return { numero, mensagem };
}

function montarTextoGrupo(mensagem, numero) {
    const destino = numero ? `\n\n📌 *Para:* @${numero}` : '';
    return `${CABECALHO}\n\n*MENSAGEM:*\n✉️ ${mensagem}${destino}\n\n🕵️‍♂️🎁 *Será que você descobre quem é o seu amigo secreto?* 🎄✨`;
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

    // 💌 Mensagem vinda do PRIVADO: número na 1ª linha + mensagem embaixo
    async handlePrivateMessage(sock, message, from, userId, content) {
        try {
            const rapido = parsearModoRapido(content);
            if (!rapido) return false;

            if (!rapido.mensagem) {
                await sock.sendMessage(from, {
                    text: '❌ *Faltou a mensagem!*\n\n' + AJUDA_MODO_RAPIDO
                });
                return true;
            }

            return await this.publicar(sock, from, userId, rapido.numero, rapido.mensagem);

        } catch (error) {
            console.error('❌ Erro ao processar mensagem anônima:', error);
            await sock.sendMessage(from, { text: '❌ Erro ao enviar sua mensagem. Tente novamente!' });
            return false;
        }
    }

    // 🚀 Valida, posta no grupo e orienta o usuário a apagar a própria mensagem
    async publicar(sock, from, userId, numero, mensagem) {
        if (contemPalavraBloqueada(mensagem).length) {
            await sock.sendMessage(from, {
                text: '🚫 *Mensagem rejeitada!*\n\nEla contém palavras que não são permitidas. 😔\n\n' +
                      '✏️ *Reescreva* sem palavrões ou ofensas e tente novamente! 💌'
            });
            return true;
        }

        const mentions = numero ? [`${numero}@s.whatsapp.net`] : [];
        const { rows } = await pool.query(
            'INSERT INTO confissoes (user_id, content) VALUES ($1, $2) RETURNING id',
            [userId, mensagem]
        );

        await sock.sendMessage(GROUP_ID, { text: montarTextoGrupo(mensagem, numero), mentions });
        await pool.query('DELETE FROM confissoes WHERE id = $1', [rows[0].id]);

        await sock.sendMessage(from, { text: '✅ *Mensagem enviada anonimamente!* 🤫💌' });

        await sock.sendMessage(from, {
            text: '🗑️ *Apague sua mensagem aqui:*\n\n' +
                  'Eu não consigo apagar a mensagem que você me enviou.\n\n' +
                  '👉 Segure a mensagem → *Apagar*'
        });

        console.log('✅ Mensagem anônima postada no grupo');
        return true;
    }
}

export default new ConfissoesHandler();