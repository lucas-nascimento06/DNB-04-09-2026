// bot/codigos/handlers/command/amigosecretodamas/mensagemNatal.js
// #cnatal (membro) -> entrega a mensagem de Natal no dia da dinâmica: FOTO/VÍDEO + TEXTO obrigatórios.
//    Precisa marcar com @ SOMENTE o amigo secreto (conferido no banco).
//    Registra, manda para a sala de check-in e atualiza a lista (enviaram / pendentes).
// #asmensagens [natal] (ADM) -> reenvia e fixa a lista na sala de check-in.

import pool from '../../../../../db.js';
import { EVENTOS, GRUPO_CHECKIN } from './config.js';
import { ehAdmin, tag, resolverEvento } from './utils.js';
import { baixarMidia, montarMidia, enviarMidiaComThumb } from '../brincadeiraNamoro/desafio.js';
import { buscarParticipante, buscarAmigo, jaSorteado, listarParticipantes, obterEvento } from './dados.js';

const CHAVE = 'natal';
const SO_NO_DIA_DA_DINAMICA = false;    // true = só vale no dia da "dataTroca" do evento (22/12). VOLTE PARA true ANTES DO DIA 22
const EXIGIR_MARCACAO = true;           // true = precisa marcar com @ o amigo secreto (e só ele)
const LIMITE_LEGENDA = 800;             // máximo de caracteres do texto repassado ao check-in
const DURACAO_FIXO = 7 * 24 * 60 * 60;  // segundos
const ESPERA_LISTA_MS = 3000;           // várias mensagens seguidas geram UMA lista só

const RODAPE =
`🎁 ━━━━ ♡ ━━━━ 🎁
_Check-in • Amigo Secreto Damas da Night_`;

const soNumero = (v) => String(v || '').split('@')[0].split(':')[0];

// ===================== TABELAS =====================
let promessaTabelas = null;

function garantirTabelasMensagem() {
    if (!promessaTabelas) {
        promessaTabelas = criarTabelas().catch((e) => {
            promessaTabelas = null;
            throw e;
        });
    }
    return promessaTabelas;
}

async function criarTabelas() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_mensagens (
            grupo     TEXT        NOT NULL,
            evento    TEXT        NOT NULL,
            user_id   TEXT        NOT NULL,
            texto     TEXT,
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (grupo, evento, user_id)
        )
    `);
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_mensagens_msgs (
            destino       TEXT        NOT NULL,
            evento        TEXT        NOT NULL,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (destino, evento)
        )
    `);
}

// ===================== BANCO =====================
async function jaEntregou(grupo, evento, userId) {
    const r = await pool.query(
        `SELECT 1 FROM damas_amigosecreto_mensagens WHERE grupo = $1 AND evento = $2 AND user_id = $3 LIMIT 1`,
        [grupo, evento, userId]
    );
    return r.rowCount > 0;
}

// true se registrou agora, false se a pessoa já tinha entregado
async function registrarMensagem(grupo, evento, userId, texto) {
    const r = await pool.query(
        `INSERT INTO damas_amigosecreto_mensagens (grupo, evento, user_id, texto)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (grupo, evento, user_id) DO NOTHING
         RETURNING user_id`,
        [grupo, evento, userId, texto || null]
    );
    return r.rowCount > 0;
}

async function idsComMensagem(grupo, evento) {
    const r = await pool.query(
        `SELECT user_id FROM damas_amigosecreto_mensagens WHERE grupo = $1 AND evento = $2`,
        [grupo, evento]
    );
    return new Set(r.rows.map((x) => x.user_id));
}

async function obterListaMensagens(destino, evento) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_amigosecreto_mensagens_msgs WHERE destino = $1 AND evento = $2`,
        [destino, evento]
    );
    return r.rows[0]?.msg_id || null;
}

async function salvarListaMensagens(destino, evento, msgId) {
    await pool.query(
        `INSERT INTO damas_amigosecreto_mensagens_msgs (destino, evento, msg_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (destino, evento) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [destino, evento, msgId]
    );
}

// usados pelo #asreset
export async function listasMensagensDoEvento(evento) {
    await garantirTabelasMensagem();
    const r = await pool.query(
        `SELECT destino, msg_id FROM damas_amigosecreto_mensagens_msgs WHERE evento = $1`,
        [evento]
    );
    return r.rows;
}

export async function limparMensagensDoEvento(evento) {
    await garantirTabelasMensagem();
    await pool.query(`DELETE FROM damas_amigosecreto_mensagens WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_mensagens_msgs WHERE evento = $1`, [evento]);
}

// ===================== HELPERS =====================
// dia (AAAA-MM-DD) no fuso de Fortaleza
const diaEmFortaleza = (data) =>
    new Intl.DateTimeFormat('en-CA', {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Fortaleza',
    }).format(new Date(data));

// "22/12"
const diaMes = (data) =>
    new Date(data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Fortaleza' });

const limparComando = (texto) =>
    String(texto || '')
        .replace(/(^|\s)#cnatal(?=\s|$)/gi, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .trim();

// ==================== #cnatal ====================
export async function tratarMensagemNatal(sock, message, from, jid, userId, img, texto, ctx) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await garantirTabelasMensagem();

    const base = EVENTOS[CHAVE];
    if (!base?.ativo) return reply(`🚫 O ${base?.nome || 'amigo secreto de Natal'} não está ativo.`);
    const ev = await obterEvento(CHAVE);

    const eu = await buscarParticipante(from, CHAVE, userId);
    if (!eu) return reply(`🤔 Você não está inscrito(a) no *${ev.nome}*.`);

    if (!(await jaSorteado(from, CHAVE))) {
        return reply(`⏳ O sorteio do *${ev.nome}* ainda não aconteceu.`);
    }

    // só vale no dia da dinâmica
    if (SO_NO_DIA_DA_DINAMICA) {
        const hoje = diaEmFortaleza(new Date());
        const diaDinamica = diaEmFortaleza(ev.dataTroca);
        if (hoje < diaDinamica) {
            return reply(
                `⏳ A entrega da mensagem de Natal é só no dia da dinâmica, *${diaMes(ev.dataTroca)}*.\n` +
                `Prepare sua mensagem com carinho e envie nesse dia! 🎄`
            );
        }
        if (hoje > diaDinamica) {
            return reply(`⌛ O prazo da entrega das mensagens de Natal (*${diaMes(ev.dataTroca)}*) já terminou.`);
        }
    }

    if (await jaEntregou(from, CHAVE, userId)) {
        return reply(`✅ Sua mensagem de Natal já foi registrada!`);
    }

    // FOTO/VÍDEO + TEXTO são OBRIGATÓRIOS: só texto, ou só mídia, nunca é aceito
    if (!img) {
        return reply(
            `🚫 *MENSAGEM NÃO REGISTRADA!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* enviar uma *foto ou vídeo* junto com o texto. Mensagens apenas com texto *não são aceitas*.\n\n` +
            `📸 Envie a *foto ou vídeo*, escreva sua mensagem na descrição e coloque *#cnatal*.`
        );
    }

    const conteudo = limparComando(texto);
    if (!conteudo.replace(/@\d+/g, ' ').trim()) {
        return reply(
            `🚫 *MENSAGEM NÃO REGISTRADA!* 🚫\n\n` +
            `⚠️ Você enviou a mídia, mas faltou o *texto*. Mensagens só com foto ou vídeo *não são aceitas*.\n\n` +
            `✍️ Escreva sua mensagem na descrição da foto/vídeo e coloque *#cnatal*.`
        );
    }

    const amigo = await buscarAmigo(from, CHAVE, userId);
    if (!amigo) return reply('⚠️ Não encontrei o seu amigo secreto. Avise um ADM.');

    // confere no banco: só pode marcar a pessoa que ela tirou
    const marcados = ctx?.mentionedJid || [];
    const idsDoAmigo = new Set([amigo.jid, amigo.jidPv, amigo.userId].filter(Boolean).map(soNumero));

    if (EXIGIR_MARCACAO && !marcados.length) {
        return reply(
            `🚫 *MENSAGEM NÃO REGISTRADA!* 🚫\n\n` +
            `⚠️ Marque com *@* a pessoa que você tirou.\n\n` +
            `🤫 Não lembra quem é? Digite *#amigo natal* e o bot te manda no PV.`
        );
    }
    if (marcados.length && !marcados.every((j) => idsDoAmigo.has(soNumero(j)))) {
        return reply(
            `🚫 *MENSAGEM NÃO REGISTRADA!* 🚫\n\n` +
            `⚠️ Essa pessoa *não é o seu amigo secreto*. Marque somente quem você tirou.\n\n` +
            `🤫 Para saber quem é, digite *#amigo natal* e o bot te manda no PV.`
        );
    }

    const buffer = await baixarMidia(message);
    if (!buffer) return reply('⚠️ Não consegui baixar sua mídia. Envie de novo.');

    const novo = await registrarMensagem(from, CHAVE, userId, conteudo);
    if (!novo) return reply(`✅ Sua mensagem de Natal já foi registrada!`);

    const jidEu = eu.jid || jid;
    const jidAmigo = amigo.jid || amigo.jidPv || null;

    await reply(
        `🎅🏻🎁 *PRESENTE DE NATAL CONFIRMADO!* 🎄✨\n\n` +
        `🎁 ${tag(jidEu, userId)}, seu presente de Natal foi registrado com sucesso! ❤️\n\n` +
        `📩 *Sala de Check-in:* ${GRUPO_CHECKIN ? 'Presente enviado e registrado! ✅🎄' : 'Registro confirmado!'}\n\n` +
        `🎄✨ Que a magia do Natal esteja com você! 🎅🏻`,
        [jidEu].filter(Boolean)
    );

    // cópia para a sala de check-in (mídia + quem enviou + para quem + texto)
    if (GRUPO_CHECKIN) {
        let legenda =
            `🎄 *MENSAGEM DE NATAL • ENTREGUE* ✅\n` +
            `👤 *De:* ${tag(jidEu, userId)}\n` +
            `🎯 *Para:* ${tag(jidAmigo, amigo.userId)}`;
        legenda += `\n\n📝 ${conteudo.length > LIMITE_LEGENDA ? conteudo.slice(0, LIMITE_LEGENDA) + '…' : conteudo}`;

        const mentions = [...new Set([jidEu, jidAmigo, ...marcados].filter(Boolean))];
        try {
            await enviarMidiaComThumb(sock, GRUPO_CHECKIN, montarMidia(img, buffer, legenda, mentions));
        } catch (e) {
            console.error('[amigosecreto] erro ao enviar mensagem de natal para o check-in:', e.message);
        }
    }

    await atualizarListaMensagens(sock, from);
}

// ==================== #asmensagens (ADM) ====================
export async function tratarListaMensagens(sock, message, from, jid, userId, texto, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }
    const { erro } = resolverEvento(texto);
    if (erro) return reply(erro);

    if (!GRUPO_CHECKIN) return reply('⚠️ O grupo de check-in ainda não foi configurado (GRUPO_CHECKIN no config.js).');
    if (!(await jaSorteado(from, CHAVE))) return reply('⏳ O sorteio ainda não aconteceu.');

    await mostrarListaMensagens(sock, from);
    return reply('📋 Lista de mensagens de Natal atualizada na sala de check-in.');
}

// ===================== LISTA (SALA DE CHECK-IN) =====================
async function montarListaMensagens(grupoDados) {
    const ev = await obterEvento(CHAVE);
    const [participantes, enviados] = await Promise.all([
        listarParticipantes(grupoDados, CHAVE),
        idsComMensagem(grupoDados, CHAVE),
    ]);

    const mentions = [];
    const contato = (jid, userId) => {
        if (jid) { mentions.push(jid); return `@${jid.split('@')[0]}`; }
        return `@${userId}`;
    };
    const numero = (i) => String(i + 1).padStart(2, '0');

    const enviou = participantes.filter((p) => enviados.has(p.userId));
    const pendentes = participantes.filter((p) => !enviados.has(p.userId));

    const linhas = (lista, bolinha) =>
        lista.length
            ? lista.map((p, i) => `${bolinha} ${numero(i)}. ${p.nome} - ${contato(p.jid, p.userId)}`).join('\n')
            : '—';

    const texto =
`╭══• ೋ•✧๑🎄๑✧•ೋ •══╮
${ev.emoji} *MENSAGENS DE NATAL* ${ev.emoji}
*DIA ${diaMes(ev.dataTroca)} • DAMAS DA NIGHT*
╰══• ೋ•✧๑🎀๑✧•ೋ •══╯

✅ *Entregaram:* ${enviou.length} de ${participantes.length}
⏳ *Pendentes:* ${pendentes.length}

╭───────────────╮
✅ *JÁ ENTREGARAM* ✅
╰───────────────╯
${linhas(enviou, '🟢')}

╭───────────────╮
⏳ *PENDENTES* ⏳
╰───────────────╯
${linhas(pendentes, '🔴')}

${RODAPE}`;

    return { texto, mentions };
}

// fila por destino: duas atualizações seguidas não geram duas listas ao mesmo tempo
const filas = new Map();
const agendados = new Map();

function enfileirar(destino, fn) {
    const anterior = filas.get(destino) || Promise.resolve();
    const atual = anterior
        .then(fn)
        .catch((e) => console.error(`[amigosecreto] erro na lista de mensagens em ${destino}:`, e.message));
    filas.set(destino, atual);
    return atual;
}

// na hora (usado pelo #asmensagens)
export function mostrarListaMensagens(sock, grupoDados) {
    if (!GRUPO_CHECKIN) return Promise.resolve();
    return enfileirar(GRUPO_CHECKIN, () => atualizar(sock, grupoDados, GRUPO_CHECKIN));
}

// com espera de 3s: várias mensagens seguidas viram UMA lista só. Retorna na hora.
export function atualizarListaMensagens(sock, grupoDados) {
    if (!GRUPO_CHECKIN) return Promise.resolve();
    clearTimeout(agendados.get(grupoDados));
    agendados.set(grupoDados, setTimeout(() => {
        agendados.delete(grupoDados);
        enfileirar(GRUPO_CHECKIN, () => atualizar(sock, grupoDados, GRUPO_CHECKIN));
    }, ESPERA_LISTA_MS));
    return Promise.resolve();
}

async function atualizar(sock, grupoDados, destino) {
    await garantirTabelasMensagem();

    // 1) remove a lista antiga (desafixa e apaga)
    const antigoId = await obterListaMensagens(destino, CHAVE);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
        catch (e) { console.error('[amigosecreto] erro ao desafixar lista de mensagens:', e.message); }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[amigosecreto] erro ao apagar lista de mensagens antiga:', e.message); }
    }

    // 2) envia a nova
    const { texto, mentions } = await montarListaMensagens(grupoDados);
    const enviada = await sock.sendMessage(destino, { text: texto, mentions });
    if (!enviada?.key?.id) return;
    await salvarListaMensagens(destino, CHAVE, enviada.key.id);

    // 3) fixa a nova (o bot precisa ser admin do check-in ou o grupo permitir)
    try {
        await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO });
    } catch (e) {
        console.error(`[amigosecreto] não consegui fixar a lista de mensagens em ${destino} (o bot é admin?):`, e.message);
    }
}