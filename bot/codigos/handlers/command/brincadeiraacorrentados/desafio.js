// bot/codigos/handlers/command/brincadeiraacorrentados/desafio.js
// Desafios dos acorrentados (1 a CONFIG.LIMITE_DESAFIOS desafios, numerados):
//  - #ndesafio | #nd  (ADM)  -> posta o desafio N (poster) e, em resposta a ele, as duplas + as regras
//  - #acorrentados + foto/vídeo -> CHECK-IN do dia (não conta como cumprido; vai para a sala de check-in
//                                  e a lista "POSTAGENS DO DIA" é reenviada)
//  - #cumpri | #cumprir | #c -> cada pessoa da dupla envia foto/vídeo + texto + #c (vale para o desafio ativo)
//  - #ndstatus | #nds (ADM)  -> reenvia a lista de status do desafio ativo na salinha de acompanhamento
//  - #vd (ADM)               -> status do desafio ativo | #vd 2 -> desafio 2 | #vd todos -> resumo geral
//
// As listas de status dos desafios ANTIGOS ficam na salinha como histórico (desafixadas e marcadas como encerradas).
// Imagens dos desafios: pasta ./imagens/. Aceita nomes como:
//   desafio1.jpg | Desafio_1_Acorrentados.png | Desafio 01.png | desafio-2-qualquer-coisa.webp
// Se o ADM mandar mídia própria, ela tem prioridade.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Jimp } from 'jimp';
import pool from '../../../../../db.js';
import { GRUPO_MODERACAO, GRUPO_PRINCIPAL, GRUPO_CHECKIN, CONFIG } from './config.js';
import { extractDigits } from './utils.js';
import { buscarParticipante, emDupla, listarDuplas } from './dados.js';
import { liberarDupla } from './fim.js';

const APAGAR_ORIGINAL = true;            // apaga a mensagem original do ADM depois de repostar (bot precisa ser admin)
const EXIGIR_TEXTO_NO_CUMPRI = false;    // true = #c só vale se tiver texto junto da foto/vídeo
const LIMITE_LEGENDA = 800;              // máximo de caracteres do texto do #c / check-in repassado à sala
const FIXAR_STATUS = true;               // a lista do desafio ativo fica fixada na salinha
const DURACAO_FIXO = 7 * 24 * 60 * 60;   // segundos
const THUMB_FOTO = true;
const THUMB_VIDEO = true;
const TAMANHO_THUMB = 256;
const NUMERO_NO_RODAPE = false;          // true = acrescenta "_🎯 Desafio N_" no fim do poster

// ---- horário do #c ----
const CUMPRI_SO_NO_DIA_DO_DESAFIO = true;       // true = o #c só vale no dia em que o desafio foi postado (ex.: desafio 1 na quinta)
const BLOQUEAR_CUMPRI_ANTES_DA_HORA = true;   // true = #c antes das 18h recebe um aviso e NÃO é registrado
const HORA_LIBERAR_CUMPRI = 18;               // a partir de que hora (Fortaleza) o #c passa a valer

// ---- check-in (#acorrentados + foto/vídeo) ----
const RESPONDER_CHECKIN = true;          // bot responde "check-in registrado" no grupo principal
const FIXAR_LISTA_CHECKIN = false;       // a lista do dia não precisa ser fixada (ela já fica sempre no fim da sala)
const MARCAR_NA_LISTA_CHECKIN = false;   // false = só o nome (não notifica ninguém a cada postagem)
const LIMITE_RESUMO_CHECKIN = 45;        // caracteres do texto de cada postagem na lista do dia
const SEPARADOR_CHECKIN = '⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘⫘';   // linha entre os blocos da resposta do check-in

const PASTA_IMAGENS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'imagens');

// "Desafio" + separador opcional (espaço, _ ou -) + número + (separador + qualquer texto) opcional + extensão
const REGEX_IMAGEM_DESAFIO = /^desafio[\s_-]*0*(\d+)(?:[\s_-].*)?\.(jpe?g|png|webp)$/i;

// imagem do desafio N (desafio1.jpg, Desafio_1_Acorrentados.png, desafio01.png...) ou null
function imagemDoDesafio(numero) {
    try {
        const arquivo = fs.readdirSync(PASTA_IMAGENS).find((f) => {
            const m = f.match(REGEX_IMAGEM_DESAFIO);
            return m && Number(m[1]) === numero;
        });
        if (arquivo) return fs.readFileSync(path.join(PASTA_IMAGENS, arquivo));
    } catch (e) {
        console.error('[acorrentados] erro ao ler imagem do desafio:', e.message);
    }
    return null;
}

async function gerarThumbnail(buffer, size = 256) {
    try {
        const image = await Jimp.read(buffer);
        image.scaleToFit({ w: size, h: size });
        return await image.getBuffer('image/jpeg');
    } catch (e) {
        console.error('[acorrentados] erro ao gerar thumbnail:', e.message);
        return null;
    }
}

// miniatura de VÍDEO: 1º quadro com ffmpeg + Jimp. Sem ffmpeg, devolve null e o vídeo segue sem miniatura.
async function gerarThumbnailVideo(buffer, size = 256) {
    const base = path.join(os.tmpdir(), `acorrentados_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    const entrada = `${base}.mp4`;
    const saida = `${base}.jpg`;
    try {
        const { default: ffmpeg } = await import('fluent-ffmpeg');
        fs.writeFileSync(entrada, buffer);
        await Promise.race([
            new Promise((resolve, reject) => {
                ffmpeg(entrada)
                    .outputOptions(['-frames:v', '1'])
                    .output(saida)
                    .on('end', resolve)
                    .on('error', reject)
                    .run();
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('ffmpeg demorou mais de 15s')), 15000)),
        ]);
        return await gerarThumbnail(fs.readFileSync(saida), size);
    } catch (e) {
        console.error('[acorrentados] erro ao gerar thumbnail do vídeo:', e.message);
        return null;
    } finally {
        for (const f of [entrada, saida]) {
            try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignora */ }
        }
    }
}

// envia a mídia já montada pelo montarMidia, com miniatura quando possível
// (exportado para o pedidos.js reaproveitar)
export async function enviarMidiaComThumb(sock, jid, msg, opcoes = {}) {
    let thumb = null;
    if (msg.image && THUMB_FOTO) thumb = await gerarThumbnail(msg.image, TAMANHO_THUMB);
    else if (msg.video && THUMB_VIDEO) thumb = await gerarThumbnailVideo(msg.video, TAMANHO_THUMB);

    if (!thumb) return sock.sendMessage(jid, msg, opcoes);
    try {
        return await sock.sendMessage(jid, { ...msg, jpegThumbnail: thumb }, opcoes);
    } catch (e) {
        console.error('[acorrentados] erro ao enviar com thumbnail, tentando sem:', e.message);
        return await sock.sendMessage(jid, msg, opcoes);
    }
}

// ===================== TABELAS =====================
let tabelasProntas = false;

export async function garantirTabelasDesafio() {
    if (tabelasProntas) return;

    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_desafios (
            id         BIGSERIAL   PRIMARY KEY,
            grupo      TEXT        NOT NULL,
            numero     INTEGER,
            texto      TEXT,
            tipo_midia TEXT,
            ativo      BOOLEAN     NOT NULL DEFAULT TRUE,
            criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_damas_acorrentados_desafios_grupo
        ON damas_acorrentados_desafios (grupo, ativo)
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_cumpridos (
            id         BIGSERIAL   PRIMARY KEY,
            desafio_id BIGINT      NOT NULL,
            grupo      TEXT        NOT NULL,
            user_id    TEXT        NOT NULL,
            texto      TEXT,
            criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (desafio_id, user_id)
        )
    `);

    // 1 mensagem de status POR DESAFIO na salinha (as antigas ficam como histórico)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_status_msgs (
            destino       TEXT        NOT NULL,
            desafio_id    BIGINT      NOT NULL,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (destino, desafio_id)
        )
    `);

    // check-ins do dia (várias por pessoa, sem UNIQUE)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_checkins (
            id         BIGSERIAL   PRIMARY KEY,
            desafio_id BIGINT      NOT NULL,
            grupo      TEXT        NOT NULL,
            user_id    TEXT        NOT NULL,
            texto      TEXT,
            criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_damas_acorrentados_checkins_desafio
        ON damas_acorrentados_checkins (desafio_id, user_id)
    `);

    // ID da lista "POSTAGENS DO DIA" mais recente (1 por desafio e destino)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_checkin_msgs (
            destino       TEXT        NOT NULL,
            desafio_id    BIGINT      NOT NULL,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (destino, desafio_id)
        )
    `);

    tabelasProntas = true;
}

// ===================== BANCO =====================
async function proximoNumero(grupo) {
    const r = await pool.query(
        `SELECT COALESCE(MAX(numero), 0) AS n FROM damas_acorrentados_desafios WHERE grupo = $1`,
        [grupo]
    );
    return Number(r.rows[0].n) + 1;
}

async function criarDesafio(grupo, numero, texto, tipoMidia) {
    // só um desafio ativo por grupo: o novo encerra o anterior (o anterior continua guardado)
    await pool.query(`UPDATE damas_acorrentados_desafios SET ativo = FALSE WHERE grupo = $1 AND ativo`, [grupo]);
    const r = await pool.query(
        `INSERT INTO damas_acorrentados_desafios (grupo, numero, texto, tipo_midia) VALUES ($1, $2, $3, $4) RETURNING id`,
        [grupo, numero, texto || null, tipoMidia || null]
    );
    return r.rows[0].id;
}

async function desafioAtivo(grupo) {
    const r = await pool.query(
        `SELECT id, numero, texto, ativo, criado_em FROM damas_acorrentados_desafios
         WHERE grupo = $1 AND ativo ORDER BY id DESC LIMIT 1`,
        [grupo]
    );
    return r.rows[0] || null;
}

async function desafioPorNumero(grupo, numero) {
    const r = await pool.query(
        `SELECT id, numero, texto, ativo FROM damas_acorrentados_desafios WHERE grupo = $1 AND numero = $2 LIMIT 1`,
        [grupo, numero]
    );
    return r.rows[0] || null;
}

async function listarDesafios(grupo) {
    const r = await pool.query(
        `SELECT id, numero, texto, ativo FROM damas_acorrentados_desafios WHERE grupo = $1 ORDER BY numero`,
        [grupo]
    );
    return r.rows;
}

async function jaCumpriu(desafioId, userId) {
    const r = await pool.query(
        `SELECT 1 FROM damas_acorrentados_cumpridos WHERE desafio_id = $1 AND user_id = $2 LIMIT 1`,
        [desafioId, userId]
    );
    return r.rowCount > 0;
}

// true se registrou agora, false se a pessoa já tinha cumprido
async function registrarCumprimento(desafioId, grupo, userId, texto) {
    const r = await pool.query(
        `INSERT INTO damas_acorrentados_cumpridos (desafio_id, grupo, user_id, texto)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (desafio_id, user_id) DO NOTHING
         RETURNING id`,
        [desafioId, grupo, userId, texto || null]
    );
    return r.rowCount > 0;
}

async function idsCumpridos(desafioId) {
    const r = await pool.query(`SELECT user_id FROM damas_acorrentados_cumpridos WHERE desafio_id = $1`, [desafioId]);
    return new Set(r.rows.map((x) => x.user_id));
}

async function obterStatusMsgId(destino, desafioId) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_acorrentados_status_msgs WHERE destino = $1 AND desafio_id = $2`,
        [destino, desafioId]
    );
    return r.rows[0]?.msg_id || null;
}

async function salvarStatusMsgId(destino, desafioId, msgId) {
    await pool.query(
        `INSERT INTO damas_acorrentados_status_msgs (destino, desafio_id, msg_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (destino, desafio_id) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [destino, desafioId, msgId]
    );
}

// ---- check-ins ----

// registra o check-in e devolve quantas postagens a pessoa já tem neste desafio
async function registrarCheckin(desafioId, grupo, userId, texto) {
    await pool.query(
        `INSERT INTO damas_acorrentados_checkins (desafio_id, grupo, user_id, texto) VALUES ($1, $2, $3, $4)`,
        [desafioId, grupo, userId, texto || null]
    );
    const r = await pool.query(
        `SELECT COUNT(*)::int AS n FROM damas_acorrentados_checkins WHERE desafio_id = $1 AND user_id = $2`,
        [desafioId, userId]
    );
    return r.rows[0].n;
}

// postagens de HOJE (horário de Fortaleza), da mais antiga para a mais nova, agrupadas por pessoa
// Map(user_id -> [{ hora: 'HH:MM', texto }])
async function checkinsDeHoje(desafioId) {
    const r = await pool.query(
        `SELECT user_id, texto,
                to_char(criado_em AT TIME ZONE 'America/Fortaleza', 'HH24:MI') AS hora
         FROM damas_acorrentados_checkins
         WHERE desafio_id = $1
           AND (criado_em AT TIME ZONE 'America/Fortaleza')::date = (NOW() AT TIME ZONE 'America/Fortaleza')::date
         ORDER BY criado_em`,
        [desafioId]
    );
    const porPessoa = new Map();
    for (const x of r.rows) {
        if (!porPessoa.has(x.user_id)) porPessoa.set(x.user_id, []);
        porPessoa.get(x.user_id).push({ hora: x.hora, texto: x.texto });
    }
    return porPessoa;
}

async function obterCheckinMsgId(destino, desafioId) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_acorrentados_checkin_msgs WHERE destino = $1 AND desafio_id = $2`,
        [destino, desafioId]
    );
    return r.rows[0]?.msg_id || null;
}

async function salvarCheckinMsgId(destino, desafioId, msgId) {
    await pool.query(
        `INSERT INTO damas_acorrentados_checkin_msgs (destino, desafio_id, msg_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (destino, desafio_id) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [destino, desafioId, msgId]
    );
}

// ===================== HELPERS =====================
const tag = (jid, userId) => `@${jid ? jid.split('@')[0] : userId}`;

// dia (AAAA-MM-DD) de uma data, no fuso de Fortaleza
function diaEmFortaleza(data) {
    return new Intl.DateTimeFormat('en-CA', {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Fortaleza',
    }).format(new Date(data));
}

// "quinta-feira, 10/12" (Fortaleza)
function diaSemanaFortaleza(data) {
    const d = new Date(data);
    const tz = 'America/Fortaleza';
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: tz });
    const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: tz });
    return `${dia}, ${dm}`;
}

// hora cheia atual (0-23) em Fortaleza
function horaEmFortaleza() {
    const h = new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit', hour12: false, timeZone: 'America/Fortaleza',
    }).format(new Date());
    return Number(h) % 24;
}

const limparComando = (texto, cmds) =>
    String(texto || '')
        .replace(new RegExp(`(^|\\s)#(${cmds.join('|')})(?=\\s|$)`, 'gi'), ' ')
        .replace(/[ \t]+\n/g, '\n')
        .trim();

// (exportado para o pedidos.js reaproveitar)
export async function baixarMidia(message) {
    try {
        let baileys;
        try { baileys = await import('@whiskeysockets/baileys'); }
        catch { baileys = await import('baileys'); }
        const buffer = await baileys.downloadMediaMessage(message, 'buffer', {});
        return Buffer.from(buffer);
    } catch (e) {
        console.error('[acorrentados] erro ao baixar mídia do desafio:', e.message);
        return null;
    }
}

// (exportado para o pedidos.js reaproveitar)
export function montarMidia(img, buffer, caption, mentions = []) {
    const ehVideo = String(img.mimetype || '').startsWith('video');
    return ehVideo
        ? { video: buffer, caption, mentions, mimetype: img.mimetype, gifPlayback: !!img.gifPlayback }
        : { image: buffer, caption, mentions };
}

// ADM = dono do bot (ownerNumbers) OU admin do grupo
export async function ehAdmin(sock, from, jid, userId, ownerNumbers = []) {
    if ((ownerNumbers || []).some((n) => extractDigits(String(n)) === userId)) return true;
    try {
        const meta = await sock.groupMetadata(from);
        const p = (meta.participants || []).find((x) =>
            [x.id, x.lid, x.jid, x.phoneNumber].filter(Boolean).some((v) => v === jid || extractDigits(v) === userId)
        );
        return !!p?.admin;
    } catch (e) {
        console.error('[acorrentados] erro ao checar admin:', e.message);
        return false;
    }
}

// ===================== #ndesafio | #nd (ADM) =====================
export async function tratarDesafio(sock, message, from, jid, userId, img, texto, ownerNumbers) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await garantirTabelasDesafio();

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode postar o desafio da brincadeira.');
    }

    const conteudo = limparComando(texto, ['ndesafio', 'nd']);
    if (!conteudo && !img) {
        return reply('✍️ Envie a *foto/vídeo* (opcional) com o *texto do desafio* e termine com *#ndesafio*.');
    }

    const numero = await proximoNumero(from);
    if (numero > CONFIG.LIMITE_DESAFIOS) {
        return reply(`🚫 O limite de *${CONFIG.LIMITE_DESAFIOS} desafios* já foi atingido. Não dá para postar o desafio ${numero}.`);
    }

    const duplas = await listarDuplas(from);
    if (!duplas.length) return reply('⛓️ Ainda não há duplas acorrentadas para receber o desafio.');

    let buffer = null;
    if (img) {
        buffer = await baixarMidia(message);
        if (!buffer) return reply('⚠️ Não consegui baixar a mídia. Envie de novo.');
    }

    // marca APENAS as pessoas das duplas e o ADM que postou (nunca o grupo todo)
    const mentions = [];
    const contato = (j, id) => {
        if (j) { mentions.push(j); return `@${j.split('@')[0]}`; }
        return `@${id}`;
    };
    const linhas = duplas.map((c, i) =>
        `${i + 1}. ${contato(c.jid_a, c.user_a)} ⛓️ ${contato(c.jid_b, c.user_b)}`
    );
    const tagAdm = contato(jid, userId);

    // MENSAGEM 2: duplas + aviso (em resposta ao poster; é a única que marca pessoas)
    const blocoDuplas =
        `⛓️ *DUPLAS DO DESAFIO ${numero}*\n${linhas.join('\n')}\n\n` +
        `*Atenção, acorrentados!* Observem e leiam com atenção o *Desafio ${numero}* postado pelo ADM ${tagAdm}. 👆`;

    // MENSAGEM 3: regras (em resposta ao poster; não marca ninguém)
    const blocoRegras =
        `📋 *COMO CUMPRIR O DESAFIO ${numero}* ⛓️💘\n\n` +
        `📸 *DURANTE O DIA:*\n` +
        `Cada integrante da dupla deverá enviar fotos ou vídeos acompanhados de um pequeno texto, mostrando como está sendo a aventura de vocês acorrentados no local determinado pelo desafio.\n\n` +
        `🚨 *ATENÇÃO:* Fotos ou vídeos são obrigatórios! Não serão aceitas participações somente com textos.\n\n` +
        `🔖 *NAS POSTAGENS DURANTE O DIA:*\n` +
        `Todas as publicações feitas ao longo do desafio deverão terminar com o comando \`#acorrentados\`.\n\n` +
        `🕕 *ÀS 18H – POSTAGEM FINAL:*\n` +
        `A partir das 18h, cada um da dupla deverá reunir os melhores momentos da aventura em uma colagem de fotos ou em um vídeo, mostrando como foi a experiência de vocês.\n\n` +
        `✅ *CONFIRMAÇÃO DO DESAFIO:*\n` +
        `Na postagem final das 18h, coloquem o comando \`#c\` para registrar e confirmar a conclusão do *DESAFIO ${numero}*.\n\n` +
        `💡 *Resumindo:*\n\n` +
        `* Durante o dia: fotos ou vídeos + texto + \`#acorrentados\`.\n` +
        `* A partir das 18h: colagem ou vídeo com os melhores momentos + \`#c\`.\n\n` +
        `🔥⛓️ *ENTREM NA BRINCADEIRA, USEM A CRIATIVIDADE E MOSTREM QUE ESSA DUPLA ESTÁ ACORRENTADA ATÉ NA DIVERSÃO!* 💘`;

    const rodape = NUMERO_NO_RODAPE ? `_🎯 Desafio ${numero}_` : '';
    const legenda = [conteudo, rodape].filter(Boolean).join('\n\n');

    const anterior = await desafioAtivo(from);
    const desafioId = await criarDesafio(
        from, numero, conteudo,
        img ? (String(img.mimetype || '').startsWith('video') ? 'video' : 'image') : null
    );

    // 1) POSTER DO DESAFIO
    let principal;
    if (img) {
        principal = await enviarMidiaComThumb(sock, from, montarMidia(img, buffer, legenda, []));
    } else {
        const padrao = imagemDoDesafio(numero);
        if (!padrao) {
            console.log(`[acorrentados] imagem do desafio ${numero} não encontrada em ${PASTA_IMAGENS} (enviando só texto)`);
        }
        principal = padrao
            ? await enviarMidiaComThumb(sock, from, { image: padrao, caption: legenda })
            : await sock.sendMessage(from, { text: legenda });
    }

    // 2) DUPLAS + aviso (em resposta ao poster)
    const citar = principal ? { quoted: principal } : {};
    await sock.sendMessage(from, { text: blocoDuplas, mentions }, citar);

    // 3) REGRAS (também em resposta ao poster)
    await sock.sendMessage(from, { text: blocoRegras }, citar);

    if (APAGAR_ORIGINAL) {
        try { await sock.sendMessage(from, { delete: message.key }); }
        catch (e) { console.error('[acorrentados] não consegui apagar a mensagem original (o bot é admin?):', e.message); }
    }

    // o desafio anterior vira histórico: desafixa e marca como encerrado (NÃO apaga)
    if (anterior) await encerrarStatusAnterior(sock, from, anterior);

    // lista de status do novo desafio (todo mundo pendente) na salinha
    await atualizarStatusDesafio(sock, from);
    console.log(`[acorrentados] desafio ${numero} postado (id ${desafioId})`);
}

// ===================== #acorrentados + foto/vídeo = CHECK-IN =====================
// Postagem do andamento durante o dia. NÃO conta como desafio cumprido (isso é só com o #c).
export async function tratarCheckin(sock, message, from, jid, userId, img, texto) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await garantirTabelasDesafio();

    const eu = await buscarParticipante(from, userId);
    const dupla = await emDupla(from, userId);
    if (!eu || !dupla) return reply('⛓️ Só quem está acorrentado(a) na brincadeira pode fazer check-in.');

    const desafio = await desafioAtivo(from);
    if (!desafio) return reply('🤔 Não há nenhum desafio ativo agora. Aguarde o ADM postar.');

    // FOTO/VÍDEO + TEXTO são OBRIGATÓRIOS: só texto, ou só mídia, nunca é aceito
    if (!img) {
        return reply(
            `🚫 *CHECK-IN NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ É *OBRIGATÓRIO* enviar uma *foto ou vídeo* junto com o texto. Check-ins apenas com texto *não são aceitos*.\n\n` +
            `📸 Envie a *foto ou vídeo*, escreva um texto na descrição e termine com *#acorrentados* (desafio ${desafio.numero}).`
        );
    }

    const conteudo = limparComando(texto, ['acorrentados']);
    if (!conteudo.replace(/@\d+/g, ' ').trim()) {
        return reply(
            `🚫 *CHECK-IN NÃO REALIZADO!* 🚫\n\n` +
            `⚠️ Você enviou a mídia, mas faltou o *texto*. Check-ins sem texto *não são aceitos*.\n\n` +
            `✍️ Escreva na descrição da foto/vídeo e termine com *#acorrentados*.`
        );
    }

    const buffer = await baixarMidia(message);
    if (!buffer) return reply('⚠️ Não consegui baixar sua mídia. Envie de novo.');

    const postagem = await registrarCheckin(desafio.id, from, userId, conteudo);

    const parceiroId = dupla.user_a === userId ? dupla.user_b : dupla.user_a;
    const parceiro = await buscarParticipante(from, parceiroId);
    const jidEu = eu.jid || jid;
    const jidParceiro = parceiro?.jid || null;
    const tagEu = tag(jidEu, userId);
    const tagParceiro = tag(jidParceiro, parceiroId);

    // número da dupla = posição na lista (igual ao da lista de status)
    const duplas = await listarDuplas(from);
    const idx = duplas.findIndex((c) => c.user_a === userId || c.user_b === userId);
    const linhaDupla = idx >= 0 ? `⛓️ *Dupla ${idx + 1}*\n` : '';

    if (RESPONDER_CHECKIN) {
        await reply(
            `📥 ${tagEu}, check-in registrado! (Postagem ${postagem})\n` +
            `${SEPARADOR_CHECKIN}\n` +
            `📸 No final do dia, juntem todas as fotos e montem uma colagem ou façam um vídeo com os melhores momentos do desafio.\n` +
            `${SEPARADOR_CHECKIN}\n` +
            `🕕 A partir das 18h, faça a postagem marcando seu parceiro(a) com o @ e coloquem o comando #c no final.\n` +
            `${SEPARADOR_CHECKIN}\n` +
            `✅ Assim, o desafio do dia será cumprido e registrado na sala de check-in dos ACORRENTADOS! ⛓️❤️`,
            [jidEu].filter(Boolean)
        );
    }

    // encaminha a postagem para a sala de check-in
    let legenda =
        `📌 *CHECK-IN • DESAFIO ${desafio.numero}*\n${linhaDupla}` +
        `${tagEu} ⛓️ ${tagParceiro}\nPostagem ${postagem} de ${tagEu}`;
    if (conteudo) {
        legenda += `\n\n📝 ${conteudo.length > LIMITE_LEGENDA ? conteudo.slice(0, LIMITE_LEGENDA) + '…' : conteudo}`;
    }
    try {
        await enviarMidiaComThumb(
            sock,
            GRUPO_CHECKIN,
            montarMidia(img, buffer, legenda, [jidEu, jidParceiro].filter(Boolean))
        );
    } catch (e) {
        console.error('[acorrentados] erro ao enviar check-in:', e.message);
    }

    // a lista "POSTAGENS DO DIA" é reenviada DEPOIS do check-in, então fica sempre por último
    await atualizarListaCheckin(sock, from);
}

// ===================== #cumpri | #cumprir | #c =====================
export async function tratarCumpri(sock, message, from, jid, userId, img, texto) {
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    await garantirTabelasDesafio();

    const eu = await buscarParticipante(from, userId);
    const dupla = await emDupla(from, userId);
    if (!eu || !dupla) return reply('⛓️ Só quem está acorrentado(a) na brincadeira pode cumprir o desafio.');

    const desafio = await desafioAtivo(from);
    if (!desafio) return reply('🤔 Não há nenhum desafio ativo agora. Aguarde o ADM postar.');

    if (await jaCumpriu(desafio.id, userId)) return reply(`✅ Você já cumpriu o desafio ${desafio.numero}!`);

    // o #c só vale no DIA em que o desafio foi postado (das 18h às 23h59 desse dia)
    if (CUMPRI_SO_NO_DIA_DO_DESAFIO && desafio.criado_em &&
        diaEmFortaleza(desafio.criado_em) !== diaEmFortaleza(new Date())) {
        return reply(
            `⌛ *PRAZO ENCERRADO!* ⌛\n\n` +
            `O *desafio ${desafio.numero}* valia só em *${diaSemanaFortaleza(desafio.criado_em)}* (das ${HORA_LIBERAR_CUMPRI}h às 23h59). Esse dia já passou.\n\n` +
            `Aguarde o ADM postar o próximo desafio. ⛓️`
        );
    }

    // antes das 18h o #c não vale: avisa e não registra nada
    if (BLOQUEAR_CUMPRI_ANTES_DA_HORA && horaEmFortaleza() < HORA_LIBERAR_CUMPRI) {
        return reply(
            `⏳ *AINDA NÃO É HORA DO #c!* ⏳\n\n` +
            `O comando *#c* só vale a partir das *${HORA_LIBERAR_CUMPRI}h*, na postagem final do desafio ${desafio.numero}.\n\n` +
            `📸 Durante o dia, mostre o andamento com *foto ou vídeo + texto + #acorrentados*.\n` +
            `🕕 Depois das ${HORA_LIBERAR_CUMPRI}h, envie a colagem ou o vídeo com os melhores momentos + *#c*. ⛓️`
        );
    }

    if (!img) {
        return reply(`📸 Envie uma *foto* ou *vídeo* com um texto e termine a descrição com *#c* (desafio ${desafio.numero}).`);
    }

    const conteudo = limparComando(texto, ['cumprir', 'cumpri', 'c']);
    if (EXIGIR_TEXTO_NO_CUMPRI && !conteudo) {
        return reply('✍️ Escreva um texto junto da foto/vídeo e termine com *#c*.');
    }

    const buffer = await baixarMidia(message);
    if (!buffer) return reply('⚠️ Não consegui baixar sua mídia. Envie de novo.');

    const novo = await registrarCumprimento(desafio.id, from, userId, conteudo);
    if (!novo) return reply(`✅ Você já cumpriu o desafio ${desafio.numero}!`);

    const parceiroId = dupla.user_a === userId ? dupla.user_b : dupla.user_a;
    const parceiro = await buscarParticipante(from, parceiroId);
    const parceiroCumpriu = await jaCumpriu(desafio.id, parceiroId);

    const jidEu = eu.jid || jid;
    const jidParceiro = parceiro?.jid || null;
    const tagEu = tag(jidEu, userId);
    const tagParceiro = tag(jidParceiro, parceiroId);

    if (parceiroCumpriu) {
        await reply(
            `🎉 ${tagEu} cumpriu o *desafio ${desafio.numero}* e a dupla está *completa*! ⛓️`,
            [jidEu].filter(Boolean)
        );
    } else {
        await reply(
            `✅ ${tagEu}, seu *desafio ${desafio.numero}* foi registrado!\nFalta seu(sua) parceiro(a) de corrente ${tagParceiro}. ⛓️`,
            [jidEu, jidParceiro].filter(Boolean)
        );
    }

    // número da dupla = posição na lista (igual ao da lista de status)
    const duplas = await listarDuplas(from);
    const idx = duplas.findIndex((c) => c.user_a === userId || c.user_b === userId);
    const linhaDupla = idx >= 0 ? `⛓️ *Dupla ${idx + 1}*\n` : '';

    // envia para a salinha de acompanhamento: mídia + frase (com o número do desafio)
    const linhaParceiro = parceiroCumpriu
        ? `🎉 A dupla completou o desafio! (${tagParceiro} já tinha cumprido)`
        : `Falta ${tagParceiro}`;
    let legenda = `🎯 *DESAFIO ${desafio.numero} — CUMPRIDO ✅*\n${linhaDupla}${tagEu} mandou seu desafio\n${linhaParceiro}`;
    if (conteudo) {
        legenda += `\n\n📝 ${conteudo.length > LIMITE_LEGENDA ? conteudo.slice(0, LIMITE_LEGENDA) + '…' : conteudo}`;
    }
    try {
        await enviarMidiaComThumb(
            sock,
            GRUPO_MODERACAO,
            montarMidia(img, buffer, legenda, [jidEu, jidParceiro].filter(Boolean))
        );
    } catch (e) {
        console.error('[acorrentados] erro ao enviar desafio para a moderação:', e.message);
    }

    await atualizarStatusDesafio(sock, from);

    // DESAFIO FINAL cumprido pelos DOIS da dupla: a corrente acaba e a dupla é liberada
    if (desafio.numero === CONFIG.DESAFIO_FINAL && parceiroCumpriu) {
        try {
            const euEhA = dupla.user_a === userId;
            await liberarDupla(sock, {
                id: dupla.id,
                grupo: from,
                user_a: dupla.user_a,
                user_b: dupla.user_b,
                jid_a: euEhA ? jidEu : jidParceiro,
                jid_b: euEhA ? jidParceiro : jidEu,
            });
        } catch (e) {
            console.error('[acorrentados] erro ao liberar a dupla após o desafio final:', e.message);
        }
    }
}

// ===================== #ndstatus | #nds (ADM) =====================
export async function tratarStatusDesafio(sock, message, from, jid, userId, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    await garantirTabelasDesafio();

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }
    if (!(await desafioAtivo(GRUPO_PRINCIPAL))) return reply('🤔 Não há nenhum desafio ativo.');

    await atualizarStatusDesafio(sock, GRUPO_PRINCIPAL);
    return reply('📋 Lista de status atualizada na salinha de acompanhamento.');
}

// ===================== #vd | #vd 2 | #vd todos (ADM) =====================
// Mostra no grupo onde o comando foi digitado. Sempre lê os dados do grupo principal.
export async function tratarVerDesafio(sock, message, from, jid, userId, ownerNumbers, lower = '#vd') {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    await garantirTabelasDesafio();

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    const arg = (lower.match(/^#vd\s+(\d{1,2}|todos)$/) || [])[1];

    const hora = new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Fortaleza',
    });

    if (arg === 'todos') {
        const desafios = await listarDesafios(GRUPO_PRINCIPAL);
        if (!desafios.length) return reply('🤔 Nenhum desafio foi postado ainda.');
        const duplas = await listarDuplas(GRUPO_PRINCIPAL);
        const linhas = [];
        for (const d of desafios) {
            const cumpridos = await idsCumpridos(d.id);
            const completas = duplas.filter((c) => cumpridos.has(c.user_a) && cumpridos.has(c.user_b)).length;
            const selo = d.ativo ? '🟢 ativo' : '🔒 encerrado';
            linhas.push(`🎯 *Desafio ${d.numero}* — ${completas}/${duplas.length} duplas completas (${selo})`);
        }
        return reply(
            `📚 *RESUMO DOS DESAFIOS* (${desafios.length}/${CONFIG.LIMITE_DESAFIOS})\n\n${linhas.join('\n')}\n\n` +
            `Use *#vd 1*, *#vd 2*... para ver o detalhe de cada um.\n🕒 _Consultado às ${hora}_`
        );
    }

    const desafio = arg ? await desafioPorNumero(GRUPO_PRINCIPAL, Number(arg)) : await desafioAtivo(GRUPO_PRINCIPAL);
    if (!desafio) {
        return reply(arg ? `🤔 O desafio ${arg} não existe.` : '🤔 Não há nenhum desafio ativo. Use *#vd todos* para ver o histórico.');
    }

    const status = await montarStatus(GRUPO_PRINCIPAL, desafio);
    return sock.sendMessage(
        from,
        { text: `${status.texto}\n\n🕒 _Consultado às ${hora}_`, mentions: status.mentions },
        { quoted: message }
    );
}

// ===================== LISTA DE STATUS (SALINHA DE ACOMPANHAMENTO) =====================
async function montarStatus(grupoDados, desafio) {
    const [duplas, cumpridos] = await Promise.all([
        listarDuplas(grupoDados),
        idsCumpridos(desafio.id),
    ]);

    const mentions = [];
    const contato = (j, id) => {
        if (j) { mentions.push(j); return `@${j.split('@')[0]}`; }
        return `@${id}`;
    };
    const linha = (j, id) =>
        cumpridos.has(id)
            ? `🟢 ${contato(j, id)} — desafio cumprido`
            : `🔴 ${contato(j, id)} — desafio pendente`;

    const completas = duplas.filter((c) => cumpridos.has(c.user_a) && cumpridos.has(c.user_b)).length;

    const blocos = duplas.map((c, i) =>
        `⛓️ *Dupla ${i + 1}*\n${linha(c.jid_a, c.user_a)}\n${linha(c.jid_b, c.user_b)}`
    );

    const selo = desafio.ativo ? '' : ' 🔒 _(encerrado)_';
    const texto =
        `📋 *ACOMPANHAMENTO — DESAFIO ${desafio.numero}*${selo}\n` +
        `✅ Duplas completas: *${completas}* de *${duplas.length}*\n\n` +
        (blocos.length ? blocos.join('\n\n') : 'Nenhuma dupla acorrentada ainda.');

    return { texto, mentions };
}

// fila por destino: duas atualizações seguidas não geram duas listas ao mesmo tempo
const filas = new Map();

function naFila(destino, fn) {
    const anterior = filas.get(destino) || Promise.resolve();
    const atual = anterior
        .then(fn)
        .catch((e) => console.error(`[acorrentados] erro no status do desafio em ${destino}:`, e.message));
    filas.set(destino, atual);
    return atual;
}

// atualiza a lista do desafio ATIVO
export function atualizarStatusDesafio(sock, grupoDados) {
    return naFila(GRUPO_MODERACAO, () => enviarStatus(sock, grupoDados, GRUPO_MODERACAO));
}

// desafio antigo: desafixa, marca como encerrado (edita o texto) e MANTÉM a mensagem no grupo
function encerrarStatusAnterior(sock, grupoDados, desafioAnterior) {
    return naFila(GRUPO_MODERACAO, async () => {
        const destino = GRUPO_MODERACAO;
        const msgId = await obterStatusMsgId(destino, desafioAnterior.id);
        if (!msgId) return;
        const key = { remoteJid: destino, fromMe: true, id: msgId };

        if (FIXAR_STATUS) {
            try { await sock.sendMessage(destino, { pin: key, type: 2 }); }
            catch (e) { console.error('[acorrentados] erro ao desafixar status antigo:', e.message); }
        }
        try {
            const status = await montarStatus(grupoDados, { ...desafioAnterior, ativo: false });
            await sock.sendMessage(destino, { text: status.texto, mentions: status.mentions, edit: key });
        } catch (e) {
            console.error('[acorrentados] não consegui marcar o status antigo como encerrado:', e.message);
        }
    });
}

async function enviarStatus(sock, grupoDados, destino) {
    const desafio = await desafioAtivo(grupoDados);
    if (!desafio) return;
    const status = await montarStatus(grupoDados, desafio);

    // 1) remove só a lista ANTERIOR DESTE MESMO desafio
    const antigoId = await obterStatusMsgId(destino, desafio.id);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        if (FIXAR_STATUS) {
            try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
            catch (e) { console.error('[acorrentados] erro ao desafixar status:', e.message); }
        }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[acorrentados] erro ao apagar status:', e.message); }
    }

    // 2) envia a nova
    const enviada = await sock.sendMessage(destino, { text: status.texto, mentions: status.mentions });
    if (!enviada?.key?.id) return;
    await salvarStatusMsgId(destino, desafio.id, enviada.key.id);

    // 3) fixa a nova
    if (FIXAR_STATUS) {
        try { await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO }); }
        catch (e) { console.error(`[acorrentados] não consegui fixar o status em ${destino} (o bot é admin?):`, e.message); }
    }
}

// ===================== LISTA "POSTAGENS DO DIA" (SALA DE CHECK-IN) =====================
async function montarListaCheckin(grupoDados, desafio) {
    const [duplas, hoje] = await Promise.all([listarDuplas(grupoDados), checkinsDeHoje(desafio.id)]);

    const mentions = [];
    const contato = (j, id, nome) => {
        if (MARCAR_NA_LISTA_CHECKIN) {
            if (j) { mentions.push(j); return `@${j.split('@')[0]}`; }
            return `@${id}`;
        }
        return nome || id;
    };

    const resumo = (t) => {
        const s = String(t || '').replace(/\s+/g, ' ').trim();
        if (!s) return '(sem texto)';
        return s.length > LIMITE_RESUMO_CHECKIN ? s.slice(0, LIMITE_RESUMO_CHECKIN) + '…' : s;
    };

    const bloco = (j, id, nome) => {
        const posts = hoje.get(id) || [];
        const cab = `👤 ${contato(j, id, nome)}`;
        if (!posts.length) return `${cab}\n   ⚪ ainda não postou`;
        return `${cab}\n` + posts.map((p, i) => `   ${i + 1}. ${p.hora} — ${resumo(p.texto)}`).join('\n');
    };

    const pessoas = duplas.flatMap((c) => [c.user_a, c.user_b]);
    const postaram = pessoas.filter((id) => hoje.has(id)).length;
    const totalPostagens = [...hoje.values()].reduce((s, a) => s + a.length, 0);
    const data = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Fortaleza' });

    const blocos = duplas.map((c, i) =>
        `⛓️ *Dupla ${i + 1}*\n${bloco(c.jid_a, c.user_a, c.nome_a)}\n${bloco(c.jid_b, c.user_b, c.nome_b)}`
    );

    const texto =
        `📸 *POSTAGENS DO DIA*\n*DESAFIO ${desafio.numero}* • 📅 ${data}\n` +
        `📝 ${totalPostagens} ${totalPostagens === 1 ? 'postagem' : 'postagens'} • ✅ *${postaram}* de *${pessoas.length}* pessoas já postaram\n\n` +
        (blocos.length ? blocos.join('\n\n') : 'Nenhuma dupla acorrentada ainda.');

    return { texto, mentions };
}

async function enviarListaCheckin(sock, grupoDados, destino) {
    const desafio = await desafioAtivo(grupoDados);
    if (!desafio) return;
    const lista = await montarListaCheckin(grupoDados, desafio);

    // 1) remove a lista anterior deste desafio
    const antigoId = await obterCheckinMsgId(destino, desafio.id);
    if (antigoId) {
        const keyAntiga = { remoteJid: destino, fromMe: true, id: antigoId };
        if (FIXAR_LISTA_CHECKIN) {
            try { await sock.sendMessage(destino, { pin: keyAntiga, type: 2 }); }
            catch (e) { console.error('[acorrentados] erro ao desafixar lista de check-in:', e.message); }
        }
        try { await sock.sendMessage(destino, { delete: keyAntiga }); }
        catch (e) { console.error('[acorrentados] erro ao apagar lista de check-in:', e.message); }
    }

    // 2) envia a nova
    const enviada = await sock.sendMessage(destino, { text: lista.texto, mentions: lista.mentions });
    if (!enviada?.key?.id) return;
    await salvarCheckinMsgId(destino, desafio.id, enviada.key.id);

    // 3) fixa (opcional)
    if (FIXAR_LISTA_CHECKIN) {
        try { await sock.sendMessage(destino, { pin: enviada.key, type: 1, time: DURACAO_FIXO }); }
        catch (e) { console.error(`[acorrentados] não consegui fixar a lista de check-in em ${destino} (o bot é admin?):`, e.message); }
    }
}

// usa a mesma fila por destino do status, então nada se atropela
export function atualizarListaCheckin(sock, grupoDados) {
    return naFila(GRUPO_CHECKIN, () => enviarListaCheckin(sock, grupoDados, GRUPO_CHECKIN));
}