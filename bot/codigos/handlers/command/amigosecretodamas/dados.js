// bot/codigos/handlers/command/amigosecretodamas/dados.js
// Banco de dados (PostgreSQL / Neon) do Amigo Secreto: participantes, sorteio, data, presentes e listas fixadas.
// Cada amigo secreto (natal / anonovo) tem seus próprios dados, separados pela coluna "evento".

import pool from '../../../../../db.js';
import { flushDC } from '../../../features/dcTracker.js';
import { CONFIG } from './config.js';
import { embaralhar } from './utils.js';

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
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_participantes (
            grupo         TEXT        NOT NULL,
            evento        TEXT        NOT NULL,
            user_id       TEXT        NOT NULL,
            jid           TEXT,
            jid_pv        TEXT,
            nome          TEXT        NOT NULL,
            foto_base64   TEXT,
            inscrito_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (grupo, evento, user_id)
        )
    `);

    // quem tirou quem (existir linhas aqui = sorteio já gerado)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_sorteio (
            grupo          TEXT        NOT NULL,
            evento         TEXT        NOT NULL,
            user_id        TEXT        NOT NULL,
            tirou_user_id  TEXT        NOT NULL,
            sorteado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (grupo, evento, user_id)
        )
    `);

    // quando a pessoa usou o #tirar (vazio = ainda não tirou). Vale também para tabela já existente.
    await pool.query(`ALTER TABLE damas_amigosecreto_sorteio ADD COLUMN IF NOT EXISTS visto_em TIMESTAMPTZ`);

    // mensagem da lista de inscritos fixada (1 por destino e por evento)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_lista_fixada (
            destino       TEXT        NOT NULL,
            evento        TEXT        NOT NULL,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (destino, evento)
        )
    `);

    // data em que o sorteio é liberado (definida com #asdata)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_config (
            evento        TEXT        PRIMARY KEY,
            data_sorteio  TIMESTAMPTZ NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // presentes enviados (#pnatal / #pano): 1 por pessoa e por evento
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_presentes (
            grupo     TEXT        NOT NULL,
            evento    TEXT        NOT NULL,
            user_id   TEXT        NOT NULL,
            texto     TEXT,
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (grupo, evento, user_id)
        )
    `);

    // mensagem da lista de presentes fixada na sala de check-in (1 por destino e por evento)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS damas_amigosecreto_presentes_msgs (
            destino       TEXT        NOT NULL,
            evento        TEXT        NOT NULL,
            msg_id        TEXT        NOT NULL,
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (destino, evento)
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
            console.error('[amigosecreto] flush falhou, seguindo:', e.message)
        );
        const result = await comTimeout(
            pool.query(`SELECT saldo FROM damas_dc_wallets WHERE user_id = $1`, [userId]),
            8000,
            'consulta de saldo'
        );
        return Number(result.rows[0]?.saldo || 0);
    } catch (e) {
        console.error('[amigosecreto] erro ao ler saldo de DC:', e.message);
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
        console.error('[amigosecreto] erro ao baixar foto:', e.message);
        return null;
    }
}

// ===================== PARTICIPANTES =====================
const mapParticipante = (r) => r && ({
    userId: r.user_id,
    jid: r.jid,
    jidPv: r.jid_pv,
    nome: r.nome,
    fotoBase64: r.foto_base64 ?? null,
});

// Insere ou atualiza. Retorna { novo: true/false }
export async function salvarParticipante(grupo, evento, { userId, jid, jidPv, nome, fotoBase64 }) {
    const r = await pool.query(
        `INSERT INTO damas_amigosecreto_participantes (grupo, evento, user_id, jid, jid_pv, nome, foto_base64)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (grupo, evento, user_id) DO UPDATE SET
            jid           = EXCLUDED.jid,
            jid_pv        = COALESCE(EXCLUDED.jid_pv, damas_amigosecreto_participantes.jid_pv),
            nome          = EXCLUDED.nome,
            foto_base64   = COALESCE(EXCLUDED.foto_base64, damas_amigosecreto_participantes.foto_base64),
            atualizado_em = NOW()
         RETURNING (xmax = 0) AS novo`,
        [grupo, evento, userId, jid, jidPv || null, nome, fotoBase64 || null]
    );
    return { novo: r.rows[0].novo };
}

export async function buscarParticipante(grupo, evento, userId) {
    const r = await pool.query(
        `SELECT user_id, jid, jid_pv, nome
         FROM damas_amigosecreto_participantes
         WHERE grupo = $1 AND evento = $2 AND user_id = $3`,
        [grupo, evento, userId]
    );
    return mapParticipante(r.rows[0]) || null;
}

// lista sem a foto (leve)
export async function listarParticipantes(grupo, evento) {
    const r = await pool.query(
        `SELECT user_id, jid, jid_pv, nome
         FROM damas_amigosecreto_participantes
         WHERE grupo = $1 AND evento = $2
         ORDER BY inscrito_em`,
        [grupo, evento]
    );
    return r.rows.map(mapParticipante);
}

export async function removerParticipante(grupo, evento, userId) {
    const r = await pool.query(
        `DELETE FROM damas_amigosecreto_participantes WHERE grupo = $1 AND evento = $2 AND user_id = $3`,
        [grupo, evento, userId]
    );
    return r.rowCount > 0;
}

// ===================== SORTEIO =====================
export async function jaSorteado(grupo, evento) {
    const r = await pool.query(
        `SELECT 1 FROM damas_amigosecreto_sorteio WHERE grupo = $1 AND evento = $2 LIMIT 1`,
        [grupo, evento]
    );
    return r.rowCount > 0;
}

// Sorteia em CÍCULO: embaralha todo mundo e cada um tira o próximo da fila (o último tira o primeiro).
// Assim ninguém tira a si mesmo e ninguém fica de fora. Transação com trava por grupo+evento.
// Retorna { ok: true, total } ou { ok: false, motivo: 'ja' | 'poucos' }
export async function realizarSorteio(grupo, evento) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`amigosecreto:${grupo}:${evento}`]);

        const ja = await client.query(
            `SELECT 1 FROM damas_amigosecreto_sorteio WHERE grupo = $1 AND evento = $2 LIMIT 1`,
            [grupo, evento]
        );
        if (ja.rowCount > 0) {
            await client.query('ROLLBACK');
            return { ok: false, motivo: 'ja' };
        }

        const pessoas = await client.query(
            `SELECT user_id FROM damas_amigosecreto_participantes WHERE grupo = $1 AND evento = $2`,
            [grupo, evento]
        );
        const ids = pessoas.rows.map((r) => r.user_id);
        if (ids.length < CONFIG.MIN_PARTICIPANTES) {
            await client.query('ROLLBACK');
            return { ok: false, motivo: 'poucos' };
        }

        const ordem = embaralhar(ids);
        const quem = ordem;
        const tirou = ordem.map((_, i) => ordem[(i + 1) % ordem.length]);

        await client.query(
            `INSERT INTO damas_amigosecreto_sorteio (grupo, evento, user_id, tirou_user_id)
             SELECT $1, $2, u, t FROM unnest($3::text[], $4::text[]) AS x(u, t)`,
            [grupo, evento, quem, tirou]
        );

        await client.query('COMMIT');
        return { ok: true, total: ids.length };
    } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
    } finally {
        client.release();
    }
}

// true se a pessoa já usou o #tirar neste evento
export async function jaTirou(grupo, evento, userId) {
    const r = await pool.query(
        `SELECT 1 FROM damas_amigosecreto_sorteio
         WHERE grupo = $1 AND evento = $2 AND user_id = $3 AND visto_em IS NOT NULL`,
        [grupo, evento, userId]
    );
    return r.rowCount > 0;
}

export async function marcarTirou(grupo, evento, userId) {
    await pool.query(
        `UPDATE damas_amigosecreto_sorteio SET visto_em = NOW()
         WHERE grupo = $1 AND evento = $2 AND user_id = $3 AND visto_em IS NULL`,
        [grupo, evento, userId]
    );
}

// quem a pessoa tirou (com foto) ou null
export async function buscarAmigo(grupo, evento, userId) {
    const r = await pool.query(
        `SELECT p.user_id, p.jid, p.jid_pv, p.nome, p.foto_base64
         FROM damas_amigosecreto_sorteio s
         JOIN damas_amigosecreto_participantes p
           ON p.grupo = s.grupo AND p.evento = s.evento AND p.user_id = s.tirou_user_id
         WHERE s.grupo = $1 AND s.evento = $2 AND s.user_id = $3`,
        [grupo, evento, userId]
    );
    return mapParticipante(r.rows[0]) || null;
}

// ===================== DATA DO SORTEIO =====================
// Date ou null (null = ADM ainda não definiu com #asdata)
export async function obterDataSorteio(evento) {
    const r = await pool.query(
        `SELECT data_sorteio FROM damas_amigosecreto_config WHERE evento = $1`,
        [evento]
    );
    return r.rows[0]?.data_sorteio ? new Date(r.rows[0].data_sorteio) : null;
}

export async function salvarDataSorteio(evento, data) {
    await pool.query(
        `INSERT INTO damas_amigosecreto_config (evento, data_sorteio)
         VALUES ($1, $2)
         ON CONFLICT (evento) DO UPDATE SET data_sorteio = EXCLUDED.data_sorteio, atualizado_em = NOW()`,
        [evento, data]
    );
}

// ===================== PRESENTES (#pnatal / #pano) =====================
export async function jaEnviouPresente(grupo, evento, userId) {
    const r = await pool.query(
        `SELECT 1 FROM damas_amigosecreto_presentes WHERE grupo = $1 AND evento = $2 AND user_id = $3 LIMIT 1`,
        [grupo, evento, userId]
    );
    return r.rowCount > 0;
}

// true se registrou agora, false se a pessoa já tinha enviado
export async function registrarPresente(grupo, evento, userId, texto) {
    const r = await pool.query(
        `INSERT INTO damas_amigosecreto_presentes (grupo, evento, user_id, texto)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (grupo, evento, user_id) DO NOTHING
         RETURNING user_id`,
        [grupo, evento, userId, texto || null]
    );
    return r.rowCount > 0;
}

export async function idsComPresente(grupo, evento) {
    const r = await pool.query(
        `SELECT user_id FROM damas_amigosecreto_presentes WHERE grupo = $1 AND evento = $2`,
        [grupo, evento]
    );
    return new Set(r.rows.map((x) => x.user_id));
}

export async function obterListaPresentes(destino, evento) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_amigosecreto_presentes_msgs WHERE destino = $1 AND evento = $2`,
        [destino, evento]
    );
    return r.rows[0]?.msg_id || null;
}

export async function salvarListaPresentes(destino, evento, msgId) {
    await pool.query(
        `INSERT INTO damas_amigosecreto_presentes_msgs (destino, evento, msg_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (destino, evento) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [destino, evento, msgId]
    );
}

// ===================== LISTA FIXADA (INSCRITOS) =====================
export async function obterListaFixada(destino, evento) {
    const r = await pool.query(
        `SELECT msg_id FROM damas_amigosecreto_lista_fixada WHERE destino = $1 AND evento = $2`,
        [destino, evento]
    );
    return r.rows[0]?.msg_id || null;
}

export async function salvarListaFixada(destino, evento, msgId) {
    await pool.query(
        `INSERT INTO damas_amigosecreto_lista_fixada (destino, evento, msg_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (destino, evento) DO UPDATE SET msg_id = EXCLUDED.msg_id, atualizado_em = NOW()`,
        [destino, evento, msgId]
    );
}

// ===================== LIMPEZA =====================
// mensagens fixadas deste evento (lista de inscritos + lista de presentes), para o #asreset apagar antes de zerar
export async function listasFixadasDoEvento(evento) {
    const r = await pool.query(
        `SELECT destino, msg_id FROM damas_amigosecreto_lista_fixada WHERE evento = $1
         UNION ALL
         SELECT destino, msg_id FROM damas_amigosecreto_presentes_msgs WHERE evento = $1`,
        [evento]
    );
    return r.rows;
}

// zera SÓ um amigo secreto (o outro não é mexido). Não toca nos DCs.
// A data do sorteio também é apagada (precisa definir de novo com #asdata).
export async function limparEvento(evento) {
    await pool.query(`DELETE FROM damas_amigosecreto_sorteio WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_participantes WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_lista_fixada WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_presentes WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_presentes_msgs WHERE evento = $1`, [evento]);
    await pool.query(`DELETE FROM damas_amigosecreto_config WHERE evento = $1`, [evento]);
}