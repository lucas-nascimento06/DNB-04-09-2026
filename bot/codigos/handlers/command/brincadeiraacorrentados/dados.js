// bot/codigos/handlers/command/brincadeiraacorrentados/dados.js
// Banco de dados (PostgreSQL / Neon) da Brincadeira dos Acorrentados:
// participantes, pedidos, duplas acorrentadas (com prazo), lista fixada
// e configuração das inscrições (abertas/fechadas).

import pool from '../../../../../db.js';
import { flushDC } from '../../../features/dcTracker.js';
import { CONFIG, GRUPO_PRINCIPAL } from './config.js';

// ===================== TABELAS =====================
let promessaTabelas = null;

export function garantirTabelas() {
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
        CREATE TABLE IF NOT EXISTS damas_acorrentados_participantes (
            grupo         TEXT        NOT NULL,
            user_id       TEXT        NOT NULL,
            jid           TEXT,
            nome          TEXT        NOT NULL,
            foto_base64   TEXT,
            inscrito_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (grupo, user_id)
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_pedidos (
            id        BIGSERIAL   PRIMARY KEY,
            grupo     TEXT        NOT NULL,
            user_de   TEXT        NOT NULL,
            user_para TEXT        NOT NULL,
            texto     TEXT,
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_damas_acorrentados_pedidos_para
        ON damas_acorrentados_pedidos (grupo, user_para)
    `);

    // duplas acorrentadas: ativa = TRUE enquanto a corrente não acabou; termina_em = início + dias
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_duplas (
            id          BIGSERIAL   PRIMARY KEY,
            grupo       TEXT        NOT NULL,
            user_a      TEXT        NOT NULL,
            user_b      TEXT        NOT NULL,
            dias        INTEGER     NOT NULL,
            desde       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            termina_em  TIMESTAMPTZ NOT NULL,
            ativa       BOOLEAN     NOT NULL DEFAULT TRUE,
            encerrada_em TIMESTAMPTZ
        )
    `);
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_damas_acorrentados_duplas_grupo
        ON damas_acorrentados_duplas (grupo, ativa)
    `);

    // ID da mensagem da lista fixada (1 por grupo de destino)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_lista_fixada (
            grupo         TEXT        PRIMARY KEY,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // configuração por grupo (inscrições abertas ou fechadas)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_acorrentados_config (
            grupo              TEXT        PRIMARY KEY,
            inscricoes_abertas BOOLEAN     NOT NULL DEFAULT TRUE,
            atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
}

// ===================== TIMEOUT =====================
const comTimeout = (p, ms, nome) =>
    Promise.race([
        p,
        new Promise((_, rej) => setTimeout(() => rej(new Error(`${nome} demorou mais de ${ms}ms`)), ms)),
    ]);

// ===================== DCs =====================
let flushEmAndamento = null;
function flushUnico() {
    if (!flushEmAndamento) {
        flushEmAndamento = comTimeout(Promise.resolve(flushDC()), 5000, 'flushDC')
            .finally(() => { flushEmAndamento = null; });
    }
    return flushEmAndamento;
}

// Lê o saldo da tabela damas_dc_wallets (a mesma usada pelo #dc). Retorna número ou null.
export async function obterDCs(userId) {
    try {
        await flushUnico().catch((e) =>
            console.error('[acorrentados] flush falhou, seguindo:', e.message)
        );
        const result = await comTimeout(
            pool.query(`SELECT saldo FROM damas_dc_wallets WHERE user_id = $1`, [userId]),
            8000,
            'consulta de saldo'
        );
        return Number(result.rows[0]?.saldo || 0);
    } catch (e) {
        console.error('[acorrentados] erro ao ler saldo de DC:', e.message);
        return null;
    }
}

// ===================== FOTO =====================
export async function baixarFotoBase64(message) {
    try {
        let baileys;
        try { baileys = await import('@whiskeysockets/baileys'); }
        catch { baileys = await import('baileys'); }
        const buffer = await comTimeout(
            baileys.downloadMediaMessage(message, 'buffer', {}),
            15000,
            'download da foto'
        );
        return Buffer.from(buffer).toString('base64');
    } catch (e) {
        console.error('[acorrentados] erro ao baixar foto:', e.message);
        return null;
    }
}

// ===================== INSCRIÇÕES (ABERTAS / FECHADAS) =====================
// Sem registro, as inscrições contam como ABERTAS. O grupo padrão é o GRUPO_PRINCIPAL.

// Abre (true) ou fecha (false) as inscrições. Retorna o valor definido.
export async function definirInscricoes(abertas, grupo = GRUPO_PRINCIPAL) {
    await garantirTabelas();
    await pool.query(
        `INSERT INTO damas_acorrentados_config (grupo, inscricoes_abertas)
         VALUES ($1, $2)
         ON CONFLICT (grupo) DO UPDATE SET
            inscricoes_abertas = EXCLUDED.inscricoes_abertas,
            atualizado_em      = NOW()`,
        [grupo, Boolean(abertas)]
    );
    return Boolean(abertas);
}

// true se as inscrições estão abertas
export async function inscricoesAbertas(grupo = GRUPO_PRINCIPAL) {
    await garantirTabelas();
    const r = await pool.query(
        `SELECT inscricoes_abertas FROM damas_acorrentados_config WHERE grupo = $1`,
        [grupo]
    );
    if (r.rowCount === 0) return true; // padrão: abertas
    return r.rows[0].inscricoes_abertas;
}

// Remove quem está inscrito mas NUNCA teve dupla (quem já foi liberado fica) e os pedidos pendentes dessas pessoas.
// Retorna a lista de removidos: [{ userId, jid, nome }]
export async function removerInscritosSemDupla(grupo = GRUPO_PRINCIPAL) {
    await garantirTabelas();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [grupo]);

        const removidos = await client.query(
            `DELETE FROM damas_acorrentados_participantes p
             WHERE p.grupo = $1
               AND NOT EXISTS (
                   SELECT 1 FROM damas_acorrentados_duplas d
                   WHERE d.grupo = p.grupo
                     AND (d.user_a = p.user_id OR d.user_b = p.user_id)
               )
             RETURNING p.user_id, p.jid, p.nome`,
            [grupo]
        );

        const ids = removidos.rows.map((r) => r.user_id);
        if (ids.length > 0) {
            await client.query(
                `DELETE FROM damas_acorrentados_pedidos
                 WHERE grupo = $1 AND (user_de = ANY($2::text[]) OR user_para = ANY($2::text[]))`,
                [grupo, ids]
            );
        }

        await client.query('COMMIT');
        return removidos.rows.map((r) => ({ userId: r.user_id, jid: r.jid, nome: r.nome }));
    } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
    } finally {
        client.release();
    }
}

// ===================== PARTICIPANTES =====================
// em_dupla = TRUE se a pessoa está numa corrente ativa
const SELECT_PARTICIPANTE = `
    SELECT p.user_id, p.jid, p.nome,
           EXISTS (
               SELECT 1 FROM damas_acorrentados_duplas d
               WHERE d.grupo = p.grupo AND d.ativa AND (d.user_a = p.user_id OR d.user_b = p.user_id)
           ) AS em_dupla,
           EXISTS (
               SELECT 1 FROM damas_acorrentados_duplas d
               WHERE d.grupo = p.grupo AND (d.user_a = p.user_id OR d.user_b = p.user_id)
           ) AS ja_teve_dupla
    FROM damas_acorrentados_participantes p`;

const mapParticipante = (r) => r && ({
    userId: r.user_id,
    jid: r.jid,
    nome: r.nome,
    emDupla: r.em_dupla,
    jaTeveDupla: r.ja_teve_dupla,
});

// Insere ou atualiza. Retorna { novo: true/false }
export async function salvarParticipante(grupo, { userId, jid, nome, fotoBase64 }) {
    const r = await pool.query(
        `INSERT INTO damas_acorrentados_participantes (grupo, user_id, jid, nome, foto_base64)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (grupo, user_id) DO UPDATE SET
            jid           = EXCLUDED.jid,
            nome          = EXCLUDED.nome,
            foto_base64   = COALESCE(EXCLUDED.foto_base64, damas_acorrentados_participantes.foto_base64),
            atualizado_em = NOW()
         RETURNING (xmax = 0) AS novo`,
        [grupo, userId, jid, nome, fotoBase64 || null]
    );
    return { novo: r.rows[0].novo };
}

export async function buscarParticipante(grupo, userId) {
    const r = await pool.query(
        `${SELECT_PARTICIPANTE} WHERE p.grupo = $1 AND p.user_id = $2`,
        [grupo, userId]
    );
    return mapParticipante(r.rows[0]) || null;
}

// procura por jid completo OU pelos dígitos do número
export async function buscarParticipantePorJidOuId(grupo, jidOuId, digitos) {
    const r = await pool.query(
        `${SELECT_PARTICIPANTE} WHERE p.grupo = $1 AND (p.jid = $2 OR p.user_id = $3) LIMIT 1`,
        [grupo, jidOuId, digitos]
    );
    return mapParticipante(r.rows[0]) || null;
}

export async function listarParticipantes(grupo) {
    const r = await pool.query(
        `${SELECT_PARTICIPANTE} WHERE p.grupo = $1 ORDER BY p.inscrito_em`,
        [grupo]
    );
    return r.rows.map(mapParticipante);
}

// ===================== PEDIDOS =====================
export async function limparPedidosExpirados(grupo) {
    await pool.query(
        `DELETE FROM damas_acorrentados_pedidos
         WHERE grupo = $1 AND criado_em < NOW() - ($2::bigint * INTERVAL '1 millisecond')`,
        [grupo, CONFIG.PEDIDO_VALIDADE_MS]
    );
}

export async function criarPedido(grupo, de, para, texto) {
    // um pedido por par (de -> para): o novo substitui o antigo
    await pool.query(
        `DELETE FROM damas_acorrentados_pedidos WHERE grupo = $1 AND user_de = $2 AND user_para = $3`,
        [grupo, de, para]
    );
    await pool.query(
        `INSERT INTO damas_acorrentados_pedidos (grupo, user_de, user_para, texto) VALUES ($1, $2, $3, $4)`,
        [grupo, de, para, texto]
    );
}

// pedidos recebidos por userId, do mais recente para o mais antigo
export async function pedidosRecebidos(grupo, userId) {
    const r = await pool.query(
        `SELECT id, user_de AS de, user_para AS para, criado_em
         FROM damas_acorrentados_pedidos
         WHERE grupo = $1 AND user_para = $2
         ORDER BY criado_em DESC`,
        [grupo, userId]
    );
    return r.rows;
}

export async function removerPedido(id) {
    await pool.query(`DELETE FROM damas_acorrentados_pedidos WHERE id = $1`, [id]);
}

// ===================== DUPLAS ACORRENTADAS =====================
// dupla ATIVA da pessoa (ou null)
export async function emDupla(grupo, userId) {
    const r = await pool.query(
        `SELECT id, user_a, user_b, termina_em FROM damas_acorrentados_duplas
         WHERE grupo = $1 AND ativa AND (user_a = $2 OR user_b = $2) LIMIT 1`,
        [grupo, userId]
    );
    return r.rows[0] || null;
}

// Acorrenta a dupla por "dias" dias (transação com trava por grupo).
// Retorna { ok: true, terminaEm } ou { ok: false } se alguém já estiver acorrentado.
export async function formarDupla(grupo, a, b, dias) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [grupo]);

        const ja = await client.query(
            `SELECT 1 FROM damas_acorrentados_duplas
             WHERE grupo = $1 AND ativa AND (user_a = ANY($2::text[]) OR user_b = ANY($2::text[])) LIMIT 1`,
            [grupo, [a, b]]
        );
        if (ja.rowCount > 0) {
            await client.query('ROLLBACK');
            return { ok: false };
        }

        // fim FIXO da brincadeira (CONFIG.FIM_BRINCADEIRA) ou, sem ele, "agora + dias"
        const fimFixo = CONFIG.FIM_BRINCADEIRA ? new Date(CONFIG.FIM_BRINCADEIRA) : null;
        const ins = await client.query(
            `INSERT INTO damas_acorrentados_duplas (grupo, user_a, user_b, dias, termina_em)
             VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW() + ($4::int * INTERVAL '1 day')))
             RETURNING termina_em`,
            [grupo, a, b, dias, fimFixo]
        );
        // remove todos os pedidos que envolvem os dois
        await client.query(
            `DELETE FROM damas_acorrentados_pedidos
             WHERE grupo = $1 AND (user_de = ANY($2::text[]) OR user_para = ANY($2::text[]))`,
            [grupo, [a, b]]
        );

        await client.query('COMMIT');
        return { ok: true, terminaEm: ins.rows[0].termina_em };
    } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
    } finally {
        client.release();
    }
}

const JOIN_DUPLAS = `
    FROM damas_acorrentados_duplas d
    LEFT JOIN damas_acorrentados_participantes pa ON pa.grupo = d.grupo AND pa.user_id = d.user_a
    LEFT JOIN damas_acorrentados_participantes pb ON pb.grupo = d.grupo AND pb.user_id = d.user_b`;

// duplas ativas do grupo
export async function listarDuplas(grupo) {
    const r = await pool.query(
        `SELECT d.id, d.user_a, d.user_b, d.dias, d.desde, d.termina_em,
                pa.nome AS nome_a, pa.jid AS jid_a,
                pb.nome AS nome_b, pb.jid AS jid_b
         ${JOIN_DUPLAS}
         WHERE d.grupo = $1 AND d.ativa
         ORDER BY d.desde`,
        [grupo]
    );
    return r.rows;
}

// duplas ativas cujo prazo já passou (ainda não avisadas)
export async function duplasVencidas() {
    const r = await pool.query(
        `SELECT d.id, d.grupo, d.user_a, d.user_b, d.dias,
                pa.nome AS nome_a, pa.jid AS jid_a,
                pb.nome AS nome_b, pb.jid AS jid_b
         ${JOIN_DUPLAS}
         WHERE d.ativa AND d.termina_em <= NOW()
         ORDER BY d.termina_em`
    );
    return r.rows;
}

// true se encerrou agora, false se a dupla já estava encerrada (evita avisar duas vezes)
export async function encerrarDupla(id) {
    const r = await pool.query(
        `UPDATE damas_acorrentados_duplas SET ativa = FALSE, encerrada_em = NOW()
         WHERE id = $1 AND ativa RETURNING id`,
        [id]
    );
    return r.rowCount > 0;
}

// ===================== LISTA FIXADA =====================
export async function obterListaFixada(grupo) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_acorrentados_lista_fixada WHERE grupo = $1`,
        [grupo]
    );
    return r.rows[0]?.msg_id || null;
}

export async function salvarListaFixada(grupo, msgId) {
    await pool.query(
        `INSERT INTO damas_acorrentados_lista_fixada (grupo, msg_id)
         VALUES ($1, $2)
         ON CONFLICT (grupo) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [grupo, msgId]
    );
}