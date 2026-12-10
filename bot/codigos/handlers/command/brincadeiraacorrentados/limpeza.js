// bot/codigos/handlers/command/brincadeiraacorrentados/limpeza.js
// #bnz (ADM) -> zera TODAS as tabelas da brincadeira dos acorrentados (recomeçar do zero).
// As tabelas continuam existindo (só ficam vazias, e os IDs voltam a 1).
// NÃO mexe nos DCs (damas_dc_wallets) nem em nada fora da brincadeira.

import pool from '../../../../../db.js';
import { ehAdmin } from './desafio.js';

const TABELAS = [
    'damas_acorrentados_participantes',
    'damas_acorrentados_pedidos',
    'damas_acorrentados_duplas',
    'damas_acorrentados_lista_fixada',
    'damas_acorrentados_desafios',
    'damas_acorrentados_cumpridos',
    'damas_acorrentados_status_msgs',
    'damas_acorrentados_checkins',
    'damas_acorrentados_checkin_msgs',
    'damas_acorrentados_config',
];

async function tabelasExistentes() {
    const existentes = [];
    for (const t of TABELAS) {
        const r = await pool.query(`SELECT to_regclass($1) AS reg`, [`public.${t}`]);
        if (r.rows[0].reg) existentes.push(t);
    }
    return existentes;
}

async function temDados(existentes) {
    for (const t of existentes) {
        const r = await pool.query(`SELECT EXISTS (SELECT 1 FROM ${t}) AS tem`);
        if (r.rows[0].tem) return true;
    }
    return false;
}

// desafixa e apaga as mensagens fixadas (lista, status e lista do dia) antes de zerar o banco
async function apagarMensagensFixadas(sock, existentes) {
    const alvos = [];
    try {
        if (existentes.includes('damas_acorrentados_lista_fixada')) {
            const r = await pool.query(`SELECT grupo AS destino, msg_id FROM damas_acorrentados_lista_fixada`);
            alvos.push(...r.rows);
        }
        if (existentes.includes('damas_acorrentados_status_msgs')) {
            const r = await pool.query(`SELECT destino, msg_id FROM damas_acorrentados_status_msgs`);
            alvos.push(...r.rows);
        }
        if (existentes.includes('damas_acorrentados_checkin_msgs')) {
            const r = await pool.query(`SELECT destino, msg_id FROM damas_acorrentados_checkin_msgs`);
            alvos.push(...r.rows);
        }
    } catch (e) {
        console.error('[acorrentados] bnz: erro ao ler mensagens fixadas:', e.message);
    }

    for (const { destino, msg_id } of alvos) {
        const key = { remoteJid: destino, fromMe: true, id: msg_id };
        try { await sock.sendMessage(destino, { pin: key, type: 2 }); } catch { /* ignora */ }
        try { await sock.sendMessage(destino, { delete: key }); } catch { /* ignora */ }
    }
}

export async function tratarLimpeza(sock, message, from, jid, userId, ownerNumbers) {
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: message });

    if (!(await ehAdmin(sock, from, jid, userId, ownerNumbers))) {
        return reply('🚫 Só ADM pode usar este comando.');
    }

    try {
        const existentes = await tabelasExistentes();

        if (!(await temDados(existentes))) {
            return reply('✨ Já está tudo limpo! Pode começar a brincadeira dos acorrentados. ⛓️');
        }

        await apagarMensagensFixadas(sock, existentes);

        if (existentes.length) {
            await pool.query(`TRUNCATE TABLE ${existentes.join(', ')} RESTART IDENTITY`);
        }

        console.log(`[acorrentados] BNZ: ${existentes.length} tabelas zeradas por ${userId}`);
        return reply('🧹 Tudo limpo! Pronto para a brincadeira dos acorrentados. ⛓️');
    } catch (e) {
        console.error('[acorrentados] erro na limpeza:', e);
        return reply('❌ Erro ao limpar. Tente novamente.');
    }
}