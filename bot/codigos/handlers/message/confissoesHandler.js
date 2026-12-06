// confissoesHandler.js - Mensagem anônima do amigo secreto:
// usuário manda no privado → bot posta no grupo → pede pro usuário apagar a mensagem dele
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

// 📋 Modelo do poster que a pessoa copia, preenche e envia no privado
const MODELO_POSTER =
`🎄🎁 *MENSAGEM ANÔNIMA DO AMIGO SECRETO* 🎅🤫✨

🎄✍️ Escreva uma mensagem para o seu amigo secreto, sem revelar quem você é: 📜❄️

*------------------------------*

💬🎁 *ESCREVA SUA MENSAGEM AQUI:*

....

📲🎅 *WHATSAPP DA PESSOA:*

+55...

*------------------------------*

ℹ️⛄ *COMO FUNCIONA:*

✅🎄 Após preencher o pôster, copie e cole-o no PV do bot.

🎁 #damasdanight #msgsecreta 🎄`;

// ignora os "...." e o "+55..." do modelo
const ehPlaceholder = (linha) => {
    const l = linha.trim();
    return /^[.…]+$/.test(l) || l === '+55...';
};

const ehMarcadorMensagem = (linha) => normalizar(linha).includes('escreva sua mensagem aqui');
const ehMarcadorTelefone = (linha) => normalizar(linha).includes('whatsapp da pessoa');
const ehSeparador = (linha) => /^\*-{5,}\*$/.test(linha.trim());

// Procura um número de telefone no texto (qualquer formato comum)
function extrairNumero(texto) {
    const candidatos = texto.match(/\+?[\d][\d\s().-]{7,}\d/g) || [];

    for (const candidato of candidatos) {
        let numero = candidato.replace(/\D/g, '');
        if (numero.length === 10 || numero.length === 11) numero = '55' + numero;
        if (numero.length >= 12 && numero.length <= 13) return numero;
    }
    return null;
}

// A mensagem fica entre "ESCREVA SUA MENSAGEM AQUI:" e "WHATSAPP DA PESSOA:";
// o número vem depois do segundo marcador.
function parsearMensagem(content) {
    const linhas = content.split('\n');

    const idxMsg = linhas.findIndex(ehMarcadorMensagem);
    const idxTel = linhas.findIndex(ehMarcadorTelefone);

    if (idxMsg === -1 || idxTel === -1 || idxTel <= idxMsg) {
        return { numero: null, mensagem: '' };
    }

    const mensagem = linhas
        .slice(idxMsg + 1, idxTel)
        .filter(l => !ehPlaceholder(l) && !ehSeparador(l))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    let idxFimTel = linhas.findIndex((l, i) => i > idxTel && ehSeparador(l));
    if (idxFimTel === -1) idxFimTel = linhas.length;

    const numero = extrairNumero(linhas.slice(idxTel + 1, idxFimTel).join('\n'));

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

    // 📮 Mensagem vinda do GRUPO: responde ao "#poster" com o modelo
    async handleGroupMessage(sock, message, from, userId, content) {
        if (content.trim().toLowerCase() !== '#poster') return false;

        try {
            await sock.sendMessage(from, { text: MODELO_POSTER });
            return true;
        } catch (error) {
            console.error('❌ Erro ao enviar poster:', error);
            return false;
        }
    }

    // 💌 Mensagem vinda do PRIVADO: processa o poster e publica sem o nome
    async handlePrivateMessage(sock, message, from, userId, content) {
        if (!/mensagem anônima do amigo secreto[\s\S]*#msgsecreta/i.test(content)) return false;

        try {
            const { numero, mensagem } = parsearMensagem(content);

            if (!mensagem) {
                await sock.sendMessage(from, {
                    text: '❌ *Preencha o poster abaixo e reenvie:*\n\n' + MODELO_POSTER
                });
                return true;
            }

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

        } catch (error) {
            console.error('❌ Erro ao processar mensagem anônima:', error);
            await sock.sendMessage(from, { text: '❌ Erro ao enviar sua mensagem. Tente novamente!' });
            return false;
        }
    }
}

export default new ConfissoesHandler();