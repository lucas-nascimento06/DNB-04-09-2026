// bot/codigos/handlers/command/brincadeiraacorrentados/inscricao.js
// #entrar | #ne -> inscrição só com foto/vídeo + #entrar (sem ficha)

import { CONFIG } from './config.js';
import { obterDCs, baixarFotoBase64, salvarParticipante } from './dados.js';
import { atualizarListaFixada } from './listas.js';

export async function tratarEntrar(sock, message, from, jid, userId, img, texto) {
    const t0 = Date.now();
    const log = (passo) => console.log(`[acorrentados-inscricao] ${userId} | ${passo} | +${Date.now() - t0}ms`);
    const reply = (t, mentions = []) => sock.sendMessage(from, { text: t, mentions }, { quoted: message });

    if (!img) {
        return reply('📸 Para se inscrever, envie uma *foto* ou *vídeo* e coloque *#entrar* na *descrição*.');
    }

    // DCs: só exige o mínimo (sem limite máximo)
    const dcs = await obterDCs(userId);
    log(`DCs = ${dcs}`);
    if (dcs === null) return reply('⚠️ Não consegui verificar seus DCs agora. Avise um ADM.');
    if (dcs < CONFIG.DC_MINIMO) {
        const faltam = CONFIG.DC_MINIMO - dcs;
        return reply(
            `🚨 *INSCRIÇÃO NÃO REALIZADA!* 🚨\n\n` +
            `⚠️ *DCs INSUFICIENTES* ⚠️\n\n` +
            `Para participar da brincadeira você precisa ter pelo menos *${CONFIG.DC_MINIMO} DCs*.\n\n` +
            `💰 Você tem: *${dcs} DCs*\n` +
            `📉 Faltam: *${faltam} DCs*\n\n` +
            `Junte mais DCs e envie a foto novamente. 📸`
        );
    }

    // nome = nome do perfil do WhatsApp
    const nome = (message.pushName || '').trim() || userId;

    // foto: baixa e guarda; vídeo: não baixa (pesado demais para o banco)
    const ehFoto = String(img.mimetype || '').startsWith('image');
    const fotoBase64 = ehFoto ? await baixarFotoBase64(message) : null;

    const { novo } = await salvarParticipante(from, { userId, jid, nome, fotoBase64 });
    log(novo ? 'SALVO (novo)' : 'SALVO (atualizado)');

    if (novo) {
        await reply(
            `✅ Inscrição confirmada!\n\n` +
            `👤 Nome: *${nome}*\n\n` +
            `Você foi adicionado(a) na lista dos *acorrentados(a) damas da night* ⛓️. Boa sorte!`
        );
    } else {
        await reply(`ℹ️ Você já está na lista dos *acorrentados(a) damas da night* ⛓️. Seus dados foram atualizados!`);
    }

    // publica e fixa a lista atualizada
    await atualizarListaFixada(sock, from);
}
