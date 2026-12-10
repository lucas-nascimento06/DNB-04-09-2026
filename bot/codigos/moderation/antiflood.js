// bot/codigos/moderation/antiflood.js
// Anti-spam. Pune quem (não sendo admin/dono/whitelist):
//   1) manda muita mídia (fotos, vídeos, figurinhas, áudios) em sequência;
//   2) manda muitas mensagens de texto em sequência ou a MESMA mensagem várias vezes;
//   3) manda mensagem de TRAVA (texto gigante, caracteres invisíveis, contato/localização/enquete
//      malformados, tipos de mensagem que usuário comum não manda) - inclusive se for EDITADA depois;
//   4) manda link/convite de OUTRO grupo de WhatsApp;
//   5) manda comando de OUTRO bot (!menu, .s, /play...) que não existe no nosso bot.
// Apenas REMOVE a pessoa do grupo e avisa os admins (NÃO envia para a blacklist:
// para voltar a enviar, troque adicionarBlacklist para true).

import { addToBlacklist } from './blacklist/blacklistFunctions.js';

export const CONFIG = {
    enabled: true,

    // MODO TESTE: true = só registra no console quem SERIA punido, sem remover ninguém.
    // Use por alguns dias antes de ligar para valer (troque para false).
    modoTeste: false,

    // DEBUG: true = mostra no console o que o antiflood está pensando (contagem de figurinhas,
    // infrações ignoradas porque a pessoa é admin/dono, mensagens suas "fromMe", etc.).
    // Depois de testar, troque para false.
    debug: true,

    // Números que nunca são punidos (só dígitos, com DDI).
    // Admins do grupo e os OWNER_NUMBERS (passados pelo messageHandler) já são ignorados.
    whitelist: [
        // '5521999999999',
    ],

    // Cada regra: se a pessoa mandar MAIS que "max" mensagens desses tipos dentro de "janelaMs", é removida.
    // Tipos: image, video, sticker, audio (música/arquivo de áudio), voice (nota de voz), document, text
    rules: [
        // Fotos/vídeos, músicas e textos NÃO têm regra de janela fixa aqui: usam "sequencias" logo abaixo (só pega envio em lote).
        // Nota de voz (gravada na hora): não passa pelas regras de "música" (audioLote/audioAviso/audioEspera),
        // só tem a proteção normal contra flood.
        { nome: 'notas de voz',      tipos: ['voice'],          max: 6, janelaMs: 20000 },
        { nome: 'mídia geral',       tipos: ['voice', 'document'], max: 4, janelaMs: 12000 },
        // Spam "lento": pouca coisa por vez, mas constante.
        { nome: 'mídia (1 min)',     tipos: ['document'], max: 4, janelaMs: 60000 },
        // FIGURINHAS: no WhatsApp figurinha é enviada uma por uma e o pessoal usa muito na conversa normal.
        // Por isso a regra é FOLGADA: só pega rajada absurda (colagem em massa / script).
        // Mais de 10 figurinhas em 20s (a 11ª remove) = flood. Conversa normal nunca chega nisso.
        // Se pegar gente normal, suba o max (ex.: 12). Para desligar, apague esta linha.
        { nome: 'figurinhas (20s)', tipos: ['sticker'], max: 10, janelaMs: 20000 },
        // Flood de texto: usa "sequencias" (textos em lote). Comandos do bot (#...) não entram na conta.
    ],

    // Envio em LOTE (músicas, fotos/vídeos e textos): conta quantas mensagens chegaram EM SEQUÊNCIA, cada uma até "gapMs"
    // depois da anterior. Se a sequência passar de "max", remove. Se houver uma pausa maior que "gapMs" entre duas,
    // a contagem recomeça do zero. Ex.: 4 em lote, pausa, mais 1 => NÃO pune. 5 em lote => pune.
    // Mensagens espaçadas passam sempre. Se o lote demora a chegar e escapa, aumente o gapMs (ex.: 5000).
    // (Figurinhas NÃO ficam aqui: são enviadas uma por uma e já são cobertas pelas regras de janela em "rules".)
    sequencias: [
        { nome: 'músicas em lote',       tipos: ['audio'],          max: 3, gapMs: 4000 },
        { nome: 'fotos em lote',         tipos: ['image'],          max: 3, gapMs: 4000 },
        { nome: 'vídeos em lote',        tipos: ['video'],          max: 2, gapMs: 4000 },
        { nome: 'textos em lote',        tipos: ['text'],           max: 8, gapMs: 4000 },
    ],

    // Lote de músicas: pode mandar "tamanho" músicas seguidas (dentro de "janelaMs"). Ao completar o lote, o bot avisa
    // e a pessoa precisa esperar "intervaloMs" para mandar uma nova sequência desse tamanho.
    // Nesse intervalo ela pode mandar 1 ou 2 músicas normalmente; uma nova sequência de 3 seguidas é removida.
    // ("tamanho" deve ser igual ao max da regra 'áudios/músicas' acima)
    // (DESATIVADO: substituído pelo "audioAviso" logo abaixo. Para voltar ao modelo lote + intervalo de 3 min, troque para true.)
    audioLote: { enabled: false, tamanho: 3, janelaMs: 20000, intervaloMs: 180000, avisar: true },

    // (DESATIVADO: agora só a regra 'áudios/músicas' atua: até 3 músicas em 20s passam, a 4ª seguida remove, sem avisos nem apagar músicas.)
    // Aviso de espera entre músicas: até 3 músicas seguidas dentro de "janelaMs" passam (a 4ª remove, regra 'áudios/músicas').
    // Quando a pessoa manda a "avisarNaQtd"-ésima música dentro da janela, o bot avisa 1x para aguardar antes de mandar outra.
    // O aviso espera "atrasoMs" e NÃO sai se a pessoa for removida nesse meio tempo (ex.: mandou a 4ª logo em seguida).
    // "janelaMs" deve ser igual ao da regra 'áudios/músicas'.
    audioAviso: { enabled: false, avisarNaQtd: 1, janelaMs: 20000, atrasoMs: 2000, avisar: true },

    // (DESATIVADO, ver nota acima.)
    // Espera entre músicas: depois de uma música aceita, TODA música enviada antes de fechar "janelaMs" é APAGADA,
    // e o bot avisa sempre (com os segundos que faltam). Só é REMOVIDO(A) quem manda 2 músicas seguidas ignorando o aviso:
    // a 2ª música apagada chegando em até "seguidasMs" depois da anterior apagada.
    // Ex.: 1ª passa e avisa; 2ª é apagada e avisa; 3ª logo em seguida (até seguidasMs) remove.
    // "janelaMs" deve ser igual ao do audioAviso.
    audioEspera: { enabled: false, janelaMs: 20000, seguidasMs: 5000, avisar: true },

    // A MESMA mensagem repetida várias vezes (ex.: "oi" x30, propaganda colada de novo e de novo)
    repeticao: { enabled: true, max: 5, janelaMs: 30000 },

    // ---------- Mensagens de TRAVA ----------
    bloquearTrava: true,
    travaMaxCaracteres: 3000,   // qualquer campo de texto maior que isso (texto, legenda, vCard, nome...) é trava
    travaMaxInvisiveis: 30,     // quantidade de caracteres invisíveis / zero-width
    travaMaxContatos: 10,       // contatos em uma mesma mensagem
    // Tipos de mensagem que um usuário comum NÃO consegue mandar pelo WhatsApp normal
    // (botões, listas, templates, pedidos...). Costumam ser trava feita por bot/cliente modificado.
    bloquearTiposEstranhos: true,

    // ---------- Link/convite de OUTRO grupo ----------
    bloquearConviteGrupo: true,
    acaoConviteGrupo: 'remover',   // 'remover' (só remove do grupo) ou 'apagar' (só apaga a mensagem)

    // ---------- Comandos de OUTROS bots ----------
    bloquearComandos: true,
    // Prefixos que indicam "comando de bot". Seu bot usa '#', então ele entra aqui:
    // qualquer #comando que NÃO esteja em comandosPermitidos é tratado como intruso.
    // (Não coloque *, ~ ou + : são usados em negrito/riscado/telefone no WhatsApp.)
    prefixosBloqueados: ['#', '!', '.', '/', '$', '&', '%'],

    // Prefixo do SEU bot.
    prefixoBot: '#',

    // Erro de digitação (#pefil, #gaod, #empretar...): se o comando for parecido com um comando REAL
    // (1-2 letras de diferença), ninguém é punido e a mensagem passa normalmente.
    toleranciaDigitacao: true,

    // O que fazer com "#algo" que NÃO existe no bot e NÃO parece erro de digitação (ex.: #vibeboa):
    //   'apagar'  = só apaga a mensagem, sem remover ninguém (recomendado)
    //   'remover' = só remove do grupo
    //   'ignorar' = não faz nada
    // Comandos de OUTROS prefixos (!menu, .s, /play) e travas sempre removem.
    acaoHashtagDesconhecida: 'apagar',

    // Comandos REAIS do seu bot (com prefixo). Comando novo no bot = adicione aqui!
    comandosPermitidos: [
        ...('a addlista adv ajuda ajudadc alerta all arrematar ativar ativos atualizaraudios ' +
        'atualizarmusicas atualizarperfil atualizarpoemas atualizarregras atualizarsaudacoes ' +
        'atualizarsignos ban bd bebado bn boanoite boatarde bomdia bt c chm closegp comando ' +
        'comandos contato contatos dad dados damasdanight damastaro dc dcasal dchelp desafio ' +
        'dmabrir dmfechar dmlukownner dmparar dp emprestar f fecharleilao fl gado golpe h homens ' +
        'hor horoscopo inativos infolista l lance lcmd leilao letra limparmusicas limpartimes ' +
        'lista m msn mulheres n next noiteperfeita not ok opengp pausar perfil play play30dc poe ' +
        'poema poemas poster promover proxima r rainhadamas rankdamas rdc rebaixar rec regras ' +
        'remlista resetardc resetarleil resetarleilao resetartudo rl rlink rmsn s salva signos ' +
        'status stk sv time times totag varredura veriflista verilista vip ' +
        'add amizade avisarconfissoes aviso confissao confissoes dm dmusical paquera ' +
        'postarconfissoes pote pronto recusar romancenoar leil dadis dadoss dadus dasos ' +
        'errou placar falta faltam rep repassar dmregras ' +
        // Brincadeira do Namoro (brincadeiraNamoroHandler.js)
        // manda = ADM, move a pessoa entre solteiras/solteiros (#manda @pessoa solteiras | solteiros)
        'entrar ne pedido np aceito na inscritos ni casais nca namorohomens nh ' +
        'namoromulheres nm namoro nr ncomandos nc listpart lp ficha manda ' +
        'acorrentados ac acomandos acc ' +
        // Banco Damas (pixHandler.js / bancoHandler.js)
        // #gpix (gera chave) | #pix (envia) | #saldo (#s) | #ricos (#r | #ranking)
        'gpix pix saldo ricos ranking ' +
        // Chá ou Café (brincadeirachaoucafe)
        // chaoucafe/cc = convite | cha/cafe = resposta | ajudachaoucafe = ajuda
        // brincadeirachaoucafe/bcc = poster + regras (ADM marca todos e fixa)
        // icc/iniciabrincadeiracc = ADM inicia a brincadeira | ebcc/encerrabrincadeiracc = ADM encerra
        'chaoucafe cc cha cafe ajudachaoucafe brincadeirachaoucafe bcc icc iniciabrincadeiracc ebcc encerrabrincadeiracc ' +
        // Amigo Secreto Damas da Night (amigosecretodamas)
        // las/lasnatal/lasano/lnatal/lano/ln/lan (+ "l" e "las" com espaço: #l natal, #las natal) = qualquer pessoa recebe a ficha de inscrição
        // insc/inscrever = inscrição (foto + ficha preenchida) | tirar/sortear = cada pessoa faz o seu sorteio (só na data)
        // amigo = reenvia no PV quem a pessoa tirou | desistir = sai da lista antes do sorteio
        // amigosecreto/asr = regras | ascomandos/asc = comandos
        // pnatal/pano = envio do presente (foto ou vídeo + texto, com o comando no final) | presente = comando de presente
        // ADM: aslista = reenvia e fixa a lista | asdata = define a data do sorteio | asreset = zera um evento
        // ADM: aspresentes = lista de presentes
        'insc inscrever amigo desistir las lasnatal lasano lnatal lano ln lan listaamigosecreto aslista asdata ' +
        'tirar sortear asreset amigosecreto asr ascomandos asc pnatal pano presente aspresentes ' +
        'sn sa sortearnatal sortearano sortearanonovo tirarnatal tirarano ' +
        // Desafio do Namoro (ndesafio/nd = ADM, cumpri/cumprir/c = casais, ndstatus/nds = ADM, vd = ADM, dlista/dl = ADM)
        // bnz = ADM, limpa e zera toda a brincadeira do namoro
        'ndesafio nd cumpri cumprir ndstatus nds vd dlista dl bnz ' +
        // Acorrentados (ADM): fecharinscricoes/fecharins = encerra as inscrições | abririnscricoes/abririns = reabre
        // limparinscritos/limparins = remove da lista quem está inscrito e não tem dupla
        'fecharinscricoes fecharins abririnscricoes abririns limparinscritos limparins')
            .split(' ').map(c => '#' + c),
        '!gado', '!bebado',
    ],

    apagarMensagens: true,          // apaga as mensagens do infrator
    avisarNoGrupo: true,            // manda aviso no grupo depois de remover
    adicionarBlacklist: false,      // FALSE = só remove do grupo, NÃO grava na blacklist (true = grava na tabela que o #addlista usa)
    grupoAvisoAdmins: '120363431558953171@g.us', // GRUPO_ADMINS; deixe '' para não avisar
    bloqueioPosRemocaoMs: 180000,   // por 3 min, qualquer mensagem que ainda chegue dele é apagada
    avisarBloqueioPosRemocao: true, // avisa 1x no grupo se a pessoa VOLTAR (ou continuar) e mandar algo durante o bloqueio
    avisoPosRemocaoAposMs: 15000,   // só avisa se a mensagem chegar mais de 15s depois da remoção (ignora o flood em andamento)
    punirNovamenteNoBloqueio: true, // se a pessoa voltar/continuar e fizer flood de novo DURANTE o bloqueio, remove de novo (usa o mesmo prazo acima)
    delayEntreDeletesMs: 2000,      // evita flood de deletes (risco de ban do número)
};

const MAX_JANELA = Math.max(
    ...CONFIG.rules.map(r => r.janelaMs),
    CONFIG.repeticao?.enabled ? CONFIG.repeticao.janelaMs : 0,
    CONFIG.audioLote?.enabled ? CONFIG.audioLote.janelaMs : 0,
    CONFIG.audioAviso?.enabled ? CONFIG.audioAviso.janelaMs : 0,
);

// Só guarda mensagens de texto no histórico se existir alguma regra que use o tipo 'text'
// (regras de janela, regras de lote/sequência ou a regra de mensagem repetida)
const RECORDA_TEXTO = CONFIG.rules.some(r => r.tipos.includes('text')) ||
    (CONFIG.sequencias || []).some(s => s.tipos.includes('text')) ||
    !!CONFIG.repeticao?.enabled;

// Comandos permitidos em minúsculo (o bot usa startsWith, então "#playxyz" também funciona nele)
const PERMITIDOS = CONFIG.comandosPermitidos.map(c => c.toLowerCase());

// Regex: prefixo (1-2 chars) + palavra que começa com letra (pode ter só 1 letra, como ".s" ou "!p"),
// seguida de espaço ou fim do texto.
// Ex.: "!menu", ".sticker", ".s", "#xyz". Não pega "." sozinho, "$100", "+5521...", "kkk", nem "*negrito*".
const escClasse = CONFIG.prefixosBloqueados.map(p => p.replace(/[\\\]\^\-]/g, '\\$&')).join('');
const REGEX_COMANDO = new RegExp('^([' + escClasse + ']{1,2})([a-zA-Z][a-zA-Z0-9_]*)(?=\\s|$)');

// Caracteres invisíveis / zero-width / espaços "vazios" usados em travas
const REGEX_INVISIVEL = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u2800\u3164\u115F\u1160]/g;
// Mais de 15 acentos/marcas combinantes empilhados (texto "zalgo")
const REGEX_EMPILHADO = /[\u0300-\u036F]{15,}/;
// Link/convite de grupo de WhatsApp
const REGEX_CONVITE = /(?:chat\.whatsapp\.com|whatsapp\.com\/invite)\/[A-Za-z0-9_-]{10,}/i;

// Tipos de mensagem que usuário comum não manda (só bots / clientes modificados).
// Obs.: respostas a botões (buttonsResponseMessage etc.) NÃO estão aqui de propósito.
const TIPOS_ESTRANHOS = [
    'buttonsMessage', 'listMessage', 'templateMessage', 'interactiveMessage',
    'orderMessage', 'productMessage', 'requestPaymentMessage',
];

const historico = new Map();     // "grupo:user" -> [{ t, tipo, key, texto }]
const punidos = new Map();       // "grupo:user" -> timestamp de expiração
const cacheMeta = new Map();     // grupo -> { t, promise }
const filaDelete = new Map();    // grupo -> Promise (fila sequencial)
const avisoSemAdmin = new Map(); // grupo -> último log "bot não é admin"
const avisadosPunido = new Set(); // "grupo:user" -> já avisou nesta punição (aviso do bloqueio pós-remoção)
const removidoEm = new Map();    // "grupo:user" -> timestamp em que a remoção terminou
const loteAudioAte = new Map();  // "grupo:user" -> timestamp até quando vale o intervalo após um lote de músicas
const avisoParAudioAte = new Map(); // "grupo:user" -> até quando não repete o aviso de "2 músicas seguidas"
const avisoEsperaAudioAte = new Map(); // "grupo:user" -> até quando não repete o aviso de espera entre músicas
const audioEstado = new Map();   // "grupo:user" -> { ok: hora da última música aceita, strikes: apagadas desde então, ultimaApagada: hora da última apagada }

const soNumero = (jid = '') => String(jid).split('@')[0].split(':')[0];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dbg = (...args) => { if (CONFIG.debug) console.log('[antiflood][DEBUG]', ...args); };

// Desembrulha viewOnce / efêmera / documento com legenda / MENSAGEM EDITADA
// e devolve o conteúdo real. "edicao" = true se a mensagem é uma edição de outra.
function desembrulhar(msg) {
    let m = msg.message;
    let edicao = false;
    if (!m) return { m: null, edicao };
    for (let i = 0; i < 5; i++) {
        const pm = m.protocolMessage || m.editedMessage?.message?.protocolMessage;
        if (pm?.editedMessage) {
            m = pm.editedMessage;
            edicao = true;
            continue;
        }
        const inner =
            m.ephemeralMessage?.message ||
            m.viewOnceMessage?.message ||
            m.viewOnceMessageV2?.message ||
            m.viewOnceMessageV2Extension?.message ||
            m.documentWithCaptionMessage?.message;
        if (!inner) break;
        m = inner;
    }
    return { m, edicao };
}

// Quais mensagens apagar: a própria; ou, se for edição, a mensagem ORIGINAL que foi editada
function chavesParaApagar(msg, groupJid, user) {
    const pm = msg.message?.protocolMessage || msg.message?.editedMessage?.message?.protocolMessage;
    if (pm?.editedMessage && pm.key?.id) {
        return [{ remoteJid: groupJid, fromMe: false, id: pm.key.id, participant: user }];
    }
    return [msg.key];
}

// Descobre o tipo de mídia da mensagem
// Áudio: nota de voz (ptt === true, gravada na hora) vira 'voice'; música/arquivo de áudio vira 'audio'.
// Só 'audio' passa pelas regras de música (audioLote / audioAviso / audioEspera).
function getTipo(m) {
    if (!m) return null;
    if (m.imageMessage) return 'image';
    if (m.videoMessage || m.ptvMessage) return 'video';
    if (m.stickerMessage) return 'sticker';
    if (m.audioMessage) return m.audioMessage.ptt ? 'voice' : 'audio';
    if (m.documentMessage) return 'document';
    return null; // texto etc. não conta como mídia
}

// Texto principal da mensagem (inclui legendas) - usado para comandos e flood de texto
function getTexto(m) {
    if (!m) return '';
    return m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.documentMessage?.caption ||
        '';
}

// TODOS os campos de texto que podem esconder trava (texto, legenda, vCard, nome, localização, enquete...)
function coletarTextos(m) {
    const out = [];
    const add = v => { if (typeof v === 'string' && v) out.push(v); };

    add(m.conversation);
    const ext = m.extendedTextMessage;
    if (ext) { add(ext.text); add(ext.title); add(ext.description); add(ext.matchedText); }
    add(m.imageMessage?.caption);
    add(m.videoMessage?.caption);
    add(m.documentMessage?.caption);
    add(m.documentMessage?.fileName);

    const c = m.contactMessage;
    if (c) { add(c.displayName); add(c.vcard); }
    for (const x of m.contactsArrayMessage?.contacts || []) { add(x.displayName); add(x.vcard); }

    const loc = m.locationMessage || m.liveLocationMessage;
    if (loc) { add(loc.name); add(loc.address); add(loc.comment); add(loc.caption); }

    const poll = m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3;
    if (poll) {
        add(poll.name);
        for (const o of poll.options || []) add(o.optionName);
    }
    return out;
}

// Distância de edição (Damerau-Levenshtein): conta troca, falta, sobra e letras trocadas de lugar
// ("gaod" -> "gado" = 1, "pefil" -> "perfil" = 1)
function distancia(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const custo = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[a.length][b.length];
}

// true se "nome" (sem prefixo) é parecido com algum comando real que usa o mesmo prefixo
function pareceErroDeDigitacao(prefixo, nome) {
    const p = prefixo[0];
    const maxDist = nome.length <= 4 ? 1 : 2; // nomes curtos: tolerância menor
    return PERMITIDOS.some(c => {
        if (c[0] !== p) return false;
        const real = c.slice(1);
        return Math.abs(real.length - nome.length) <= maxDist && distancia(real, nome) <= maxDist;
    });
}

// Procura sinais de trava nos campos de texto. Retorna descrição ou null.
function analisarTextosTrava(textos) {
    for (const t of textos) {
        if (t.length > CONFIG.travaMaxCaracteres) return 'texto gigante';
        if ((t.match(REGEX_INVISIVEL) || []).length > CONFIG.travaMaxInvisiveis) return 'caracteres invisíveis';
        if (REGEX_EMPILHADO.test(t)) return 'caracteres empilhados';
    }
    return null;
}

// Retorna { motivo, acao, titulo } se a mensagem é trava, convite de grupo ou comando de outro bot; senão null.
// acao: 'remover' (remove do grupo) ou 'apagar' (só apaga a mensagem)
function detectarGatilho(m) {
    if (!m) return null;
    const textos = coletarTextos(m);

    if (CONFIG.bloquearTrava) {
        const trava = motivo => ({ motivo: `mensagem de trava (${motivo})`, acao: 'remover', titulo: 'TRAVA' });

        const t = analisarTextosTrava(textos);
        if (t) return trava(t);

        if ((m.contactsArrayMessage?.contacts?.length || 0) > CONFIG.travaMaxContatos) return trava('contatos demais');

        const poll = m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3;
        if (poll && (poll.options?.length || 0) > 12) return trava('enquete com opções demais');

        if (CONFIG.bloquearTiposEstranhos) {
            const estranho = TIPOS_ESTRANHOS.find(k => m[k]);
            if (estranho) return trava(`tipo suspeito: ${estranho}`);
        }
    }

    if (CONFIG.bloquearConviteGrupo) {
        if (m.groupInviteMessage || textos.some(t => REGEX_CONVITE.test(t))) {
            return {
                motivo: 'link de convite de outro grupo',
                acao: CONFIG.acaoConviteGrupo === 'apagar' ? 'apagar' : 'remover',
                titulo: 'LINK DE CONVITE',
            };
        }
    }

    if (CONFIG.bloquearComandos) {
        const mt = getTexto(m).trimStart().match(REGEX_COMANDO);
        if (mt) {
            const cmd = (mt[1] + mt[2]).toLowerCase();
            // Igual ao bot (que usa startsWith): exato, ou começa com comando de 4+ letras (5+ contando o prefixo)
            const ok = PERMITIDOS.some(c => cmd === c || (c.length >= 5 && cmd.startsWith(c)));
            if (!ok) {
                // Erro de digitação de comando real (#pefil, #gaod...): nunca pune, deixa passar
                if (CONFIG.toleranciaDigitacao && pareceErroDeDigitacao(mt[1], mt[2].toLowerCase())) return null;

                const cmdCurto = cmd.slice(0, 30);
                // "#algo" desconhecido (prefixo do nosso bot): ação configurável, por padrão só apaga
                if (mt[1].startsWith(CONFIG.prefixoBot)) {
                    if (CONFIG.acaoHashtagDesconhecida === 'ignorar') return null;
                    return {
                        motivo: `comando desconhecido (${cmdCurto})`,
                        acao: CONFIG.acaoHashtagDesconhecida === 'remover' ? 'remover' : 'apagar',
                        titulo: 'COMANDO DESCONHECIDO',
                    };
                }
                // Comando de OUTRO bot (!menu, .s, /play...): remove
                return { motivo: `comando de bot (${cmdCurto})`, acao: 'remover', titulo: 'COMANDO DE BOT' };
            }
        }
    }
    return null;
}

// Cacheia a PROMISE (e não o resultado), assim mensagens simultâneas não disparam várias consultas
function getMeta(sock, groupJid) {
    const c = cacheMeta.get(groupJid);
    if (c && Date.now() - c.t < 60000) return c.promise;
    const promise = sock.groupMetadata(groupJid).catch(err => {
        cacheMeta.delete(groupJid);
        throw err;
    });
    cacheMeta.set(groupJid, { t: Date.now(), promise });
    return promise;
}

// Compara por número e também por LID / phoneNumber (WhatsApp novo usa @lid em alguns grupos)
function mesmoUsuario(p, jid) {
    const alvo = soNumero(jid);
    if (!alvo) return false;
    return [p.id, p.lid, p.jid, p.phoneNumber].some(x => x && soNumero(x) === alvo);
}

function ehAdmin(meta, jid) {
    return meta.participants.some(p => mesmoUsuario(p, jid) && (p.admin === 'admin' || p.admin === 'superadmin'));
}

function botEhAdmin(sock, meta) {
    const ids = [sock.user?.id, sock.user?.lid].filter(Boolean);
    return ids.some(id => ehAdmin(meta, id));
}

// A blacklist guarda só os dígitos do TELEFONE. Se o usuário aparece como @lid,
// procuramos o telefone real nos metadados (precisa ser ANTES de remover o cara do grupo).
function resolverTelefone(meta, user, msg) {
    const p = meta.participants.find(x => mesmoUsuario(x, user));
    const candidatos = [p?.phoneNumber, p?.jid, p?.id, msg.key?.participantAlt, user];
    const real = candidatos.find(c => c && String(c).endsWith('@s.whatsapp.net'));
    if (real) return { digits: soNumero(real), ehLid: false };
    return { digits: soNumero(user), ehLid: true }; // sem telefone disponível: usa o que tem (igual ao scan/onUserJoined)
}

async function apagarComRetry(sock, groupJid, key) {
    for (let i = 0; i < 2; i++) {
        try {
            await sock.sendMessage(groupJid, { delete: key });
            return true;
        } catch (_) {
            await sleep(1000);
        }
    }
    return false;
}

function enfileirarDelete(sock, groupJid, keys) {
    const anterior = filaDelete.get(groupJid) || Promise.resolve();
    const proxima = anterior.then(async () => {
        for (const key of keys) {
            await apagarComRetry(sock, groupJid, key);
            await sleep(CONFIG.delayEntreDeletesMs);
        }
    });
    filaDelete.set(groupJid, proxima.catch(() => {}));
}

const dataHora = () =>
    new Date().toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });

// Avisa (1x por lote) que a pessoa completou a sequência de músicas permitida. Não bloqueia o fluxo.
// tipoAviso: 'lote' (completou as 3 permitidas) ou 'par' (mandou 2 durante o intervalo: a próxima precisa esperar)
async function avisarLoteAudio(sock, msg, groupJid, user, idUser, ownerNumbers, tipoAviso = 'lote') {
    try {
        const al = CONFIG.audioLote;
        const livres = new Set([...CONFIG.whitelist, ...ownerNumbers].map(soNumero));
        if (livres.has(soNumero(user)) || (msg.key.participantAlt && livres.has(soNumero(msg.key.participantAlt)))) return;
        const meta = await getMeta(sock, groupJid);
        if (ehAdmin(meta, user) || (msg.key.participantAlt && ehAdmin(meta, msg.key.participantAlt))) return;
        if (punidos.has(idUser)) return; // foi punido enquanto esperávamos
        if (CONFIG.modoTeste) {
            console.log(`[antiflood][TESTE] avisaria lote de ${al.tamanho} músicas: ${user} em ${groupJid}`);
            return;
        }
        if (!al.avisar) return;
        const minutos = Math.max(1, Math.round(al.intervaloMs / 60000));
        const segundos = Math.round(al.janelaMs / 1000);
        const texto = tipoAviso === 'par'
            ? `⏳ @${soNumero(user)}, você mandou *${al.tamanho - 1} músicas* seguidas. ` +
              `Espere uns *${segundos} segundos* para mandar a próxima, senão será removido(a) por flood/spam.`
            : `🎵 @${soNumero(user)}, você mandou *${al.tamanho} músicas* seguidas. ` +
              `Esse é o máximo permitido de uma vez pelo anti-flood/spam.\n` +
              `Espere uns *${minutos} min* para enviar uma nova sequência de ${al.tamanho} músicas. ` +
              `Até lá você pode enviar 1 ou 2 normalmente.`;
        await sock.sendMessage(groupJid, { text: texto, mentions: [user] });
    } catch (err) {
        console.error('[antiflood] erro ao avisar lote de músicas:', err.message);
    }
}

// Avisa (1x por janela) para aguardar antes de mandar outra música. Não bloqueia o fluxo.
// Espera um instante e só envia se a pessoa NÃO tiver sido removida nesse meio tempo.
async function avisarEsperaAudio(sock, msg, groupJid, user, idUser, ownerNumbers) {
    try {
        const aa = CONFIG.audioAviso;
        const livres = new Set([...CONFIG.whitelist, ...ownerNumbers].map(soNumero));
        if (livres.has(soNumero(user)) || (msg.key.participantAlt && livres.has(soNumero(msg.key.participantAlt)))) return;
        const meta = await getMeta(sock, groupJid);
        if (ehAdmin(meta, user) || (msg.key.participantAlt && ehAdmin(meta, msg.key.participantAlt))) return;
        await sleep(aa.atrasoMs);
        if (punidos.has(idUser)) return; // foi removido(a) enquanto esperávamos: não faz sentido avisar
        if (CONFIG.modoTeste) {
            console.log(`[antiflood][TESTE] avisaria espera entre músicas: ${user} em ${groupJid}`);
            return;
        }
        if (!aa.avisar) return;
        const segundos = Math.round(aa.janelaMs / 1000);
        await sock.sendMessage(groupJid, {
            text:
                `🚨⚠️ *ATENÇÃO* ⚠️🚨\n` +
                `━━━━━━━━━━━━━━━━━━\n\n` +
                `🎵 @${soNumero(user)}, aguarde ⏳ *${segundos} SEGUNDOS* para enviar outra música novamente, para não abusar.\n\n` +
                `🛡️ O sistema *ANTI-FLOOD/SPAM* está *ATIVO*.\n` +
                `❌ Se continuar mandando músicas em curto intervalo, você poderá ser *REMOVIDO(A)* do grupo.\n\n` +
                `━━━━━━━━━━━━━━━━━━`,
            mentions: [user],
        });
    } catch (err) {
        console.error('[antiflood] erro ao avisar espera entre músicas:', err.message);
    }
}

// Música enviada antes de fechar a janela de espera: apaga SÓ essa mensagem e avisa. Retorna true se tratou a mensagem.
async function apagarMusicaEspera(sock, msg, groupJid, user, idUser, ownerNumbers, restanteMs) {
    const livres = new Set([...CONFIG.whitelist, ...ownerNumbers].map(soNumero));
    if (livres.has(soNumero(user)) || (msg.key.participantAlt && livres.has(soNumero(msg.key.participantAlt)))) return false;
    const meta = await getMeta(sock, groupJid);
    if (ehAdmin(meta, user) || (msg.key.participantAlt && ehAdmin(meta, msg.key.participantAlt))) return false;
    if (!botEhAdmin(sock, meta)) return false; // sem admin não dá para apagar mensagem de outra pessoa
    if (CONFIG.modoTeste) {
        console.log(`[antiflood][TESTE] apagaria música enviada antes da espera: ${user} em ${groupJid}`);
        return false;
    }
    if (CONFIG.apagarMensagens) enfileirarDelete(sock, groupJid, [msg.key]);
    console.log(`[antiflood] música apagada (antes da espera) de ${user} em ${groupJid}`);
    if (CONFIG.audioEspera.avisar && !punidos.has(idUser)) {
        avisarMusicaApagada(sock, groupJid, user, idUser, restanteMs);
    }
    return true;
}

// Aviso de que a música foi apagada. Espera um instante e não envia se a pessoa for removida nesse meio tempo.
async function avisarMusicaApagada(sock, groupJid, user, idUser, restanteMs) {
    try {
        const atraso = CONFIG.audioAviso?.atrasoMs ?? 2000;
        await sleep(atraso);
        if (punidos.has(idUser)) return; // foi removido(a) enquanto esperávamos
        const janela = Math.round(CONFIG.audioEspera.janelaMs / 1000);
        const faltam = Math.max(1, Math.ceil((restanteMs - atraso) / 1000));
        await sock.sendMessage(groupJid, {
            text:
                `🚨⚠️ *ATENÇÃO* ⚠️🚨\n` +
                `━━━━━━━━━━━━━━━━━━\n\n` +
                `⛔ @${soNumero(user)}, ainda não fechou os *${janela} SEGUNDOS*!\n` +
                `🗑️ Sua música foi *APAGADA*. Aguarde mais uns *${faltam} segundos* para enviar a próxima. Não seja teimoso(a)!\n\n` +
                `🛡️ O sistema *ANTI-FLOOD/SPAM* está *ATIVO*.\n` +
                `❌ Se insistir, você será *REMOVIDO(A)* do grupo.\n\n` +
                `━━━━━━━━━━━━━━━━━━`,
            mentions: [user],
        });
    } catch (err) {
        console.error('[antiflood] erro ao avisar música apagada:', err.message);
    }
}

/**
 * Chame no começo do handler de mensagens (o mais cedo possível, com await).
 * Retorna true se a mensagem foi tratada como infração (aí o handler dá "return").
 * Em qualquer erro retorna false, então nunca atrapalha o fluxo normal do bot.
 *
 * @param {object} sock
 * @param {object} msg
 * @param {string[]} ownerNumbers números (só dígitos) que nunca são punidos
 */
export async function antiFlood(sock, msg, ownerNumbers = []) {
    try {
        if (!CONFIG.enabled) return false;
        const groupJid = msg.key?.remoteJid;
        if (!groupJid || !groupJid.endsWith('@g.us')) return false;
        if (msg.key.fromMe) {
            // Se você testa mandando figurinha pelo MESMO celular/número do bot, a mensagem vem como fromMe e é ignorada.
            if (CONFIG.debug && msg.message?.stickerMessage) {
                dbg('figurinha IGNORADA: foi enviada pelo próprio número do bot (fromMe). Teste com outro número.');
            }
            return false;
        }

        const user = msg.key.participant || msg.participant;
        if (!user) return false;

        const idUser = `${groupJid}:${soNumero(user)}`;

        // Já foi removido recentemente: só apaga o que ainda chegar
        const checarPunido = () => {
            const exp = punidos.get(idUser);
            if (!exp) return false;
            if (Date.now() < exp) return true;
            punidos.delete(idUser);
            avisadosPunido.delete(idUser);
            removidoEm.delete(idUser);
            return false;
        };
        const apagarSobra = () => {
            if (CONFIG.apagarMensagens) enfileirarDelete(sock, groupJid, chavesParaApagar(msg, groupJid, user));

            // Avisa só na primeira mensagem apagada DEPOIS que a remoção terminou (pessoa voltou ao grupo / continua nele).
            // Mensagens do próprio flood que chegam durante a remoção não disparam o aviso.
            const rem = removidoEm.get(idUser);
            if (CONFIG.avisarBloqueioPosRemocao && rem && Date.now() - rem > CONFIG.avisoPosRemocaoAposMs && !avisadosPunido.has(idUser)) {
                avisadosPunido.add(idUser);
                const exp = punidos.get(idUser) || Date.now();
                const minutos = Math.max(1, Math.ceil((exp - Date.now()) / 60000));
                try {
                    sock.sendMessage(groupJid, {
                        text:
                            `⚠️ @${soNumero(user)}, você foi bloqueado(a) por flood/spam.\n` +
                            `Suas mensagens serão apagadas por mais *${minutos} min*. ` +
                            `Depois disso você volta a poder enviar normalmente.`,
                        mentions: [user],
                    }).catch(() => {});
                } catch (_) { /* ignora */ }
            }
            return true;
        };
        // Durante o bloqueio: mensagens que chegam logo após a remoção (flood em andamento) só são apagadas.
        // Passado o prazo, a mensagem é analisada normalmente: se violar as regras de novo, remove outra vez.
        const punidoAgora = checarPunido();
        const remInicial = removidoEm.get(idUser);
        const reanalisar = punidoAgora && CONFIG.punirNovamenteNoBloqueio && !!remInicial &&
            Date.now() - remInicial > CONFIG.avisoPosRemocaoAposMs;
        if (punidoAgora && !reanalisar) return apagarSobra();
        // Quando reanalisando e NÃO houve nova infração, a mensagem continua sendo apagada (como antes)
        const saiSemPunir = () => (reanalisar ? apagarSobra() : false);

        // ---- Análise barata (só memória, sem consultar o WhatsApp) ----
        const { m, edicao } = desembrulhar(msg);
        if (!m) return saiSemPunir();

        const tipo = getTipo(m);
        const texto = getTexto(m);
        const gat = detectarGatilho(m);
        const gatilho = gat?.motivo || null;

        // Mensagem editada só importa se virou trava/convite/comando; não conta para flood
        if (edicao && !gatilho) return saiSemPunir();

        let tipoHist = tipo;
        if (!tipoHist && RECORDA_TEXTO && texto && !edicao && !texto.trimStart().startsWith(CONFIG.prefixoBot)) {
            tipoHist = 'text';
        }
        if (!tipoHist && !gatilho) return saiSemPunir();

        if (tipoHist && tipoHist !== 'text') dbg(`recebido tipo=${tipoHist} de ${user}`);

        const agora = Date.now();
        let lista = [];
        let violada = null;
        let qtdViolada = 0;
        let loteCompleto = false;
        let avisoPar = false;
        let avisoEspera = false;
        let esperaApagar = false;
        let esperaRestanteMs = 0;

        if (gatilho) {
            // Trava / convite / comando de outro bot: punição imediata na primeira mensagem
            lista = chavesParaApagar(msg, groupJid, user).map(key => ({ t: agora, tipo: 'texto', key }));
        } else {
            const norm = tipoHist === 'text' ? texto.trim().toLowerCase().slice(0, 200) : null;

            // Registra no histórico e limpa o que já saiu da janela
            lista = (historico.get(idUser) || []).filter(e => agora - e.t <= MAX_JANELA);
            lista.push({ t: agora, tipo: tipoHist, key: msg.key, texto: norm });
            historico.set(idUser, lista);

            // Regras por tipo
            for (const r of CONFIG.rules) {
                const qtd = lista.filter(e => r.tipos.includes(e.tipo) && agora - e.t <= r.janelaMs).length;
                if (r.tipos.includes(tipoHist)) dbg(`${r.nome}: ${qtd}/${r.max} em ${Math.round(r.janelaMs / 1000)}s`);
                if (qtd > r.max) { violada = r; qtdViolada = qtd; break; }
            }
            // Mesma mensagem repetida
            if (!violada && CONFIG.repeticao?.enabled && norm) {
                const rp = CONFIG.repeticao;
                const qtd = lista.filter(e => e.texto === norm && agora - e.t <= rp.janelaMs).length;
                if (qtd > rp.max) { violada = { nome: 'mensagens repetidas', janelaMs: rp.janelaMs }; qtdViolada = qtd; }
            }
            // Envio em lote: sequência de mensagens chegando cada uma logo após a anterior
            if (!violada) {
                for (const sq of CONFIG.sequencias || []) {
                    if (!sq.tipos.includes(tipoHist)) continue;
                    const itens = lista.filter(e => sq.tipos.includes(e.tipo));
                    let seq = 1;
                    for (let k = itens.length - 1; k > 0; k--) {
                        if (itens[k].t - itens[k - 1].t <= sq.gapMs) seq++;
                        else break;
                    }
                    if (tipoHist !== 'text') dbg(`${sq.nome}: seq=${seq}/${sq.max} (gap máx ${sq.gapMs}ms)`);
                    if (seq > sq.max) {
                        const span = itens[itens.length - 1].t - itens[itens.length - seq].t;
                        violada = { nome: sq.nome, janelaMs: Math.max(1000, span) };
                        qtdViolada = seq;
                        break;
                    }
                }
            }
            // Lote de músicas: completou a sequência permitida?
            if (!violada && tipoHist === 'audio' && CONFIG.audioLote?.enabled) {
                const al = CONFIG.audioLote;
                const qtdAudio = lista.filter(e => e.tipo === 'audio' && agora - e.t <= al.janelaMs).length;
                if (qtdAudio === al.tamanho) {
                    if (agora < (loteAudioAte.get(idUser) || 0)) {
                        // nova sequência de 3 sem esperar o intervalo: infração
                        violada = { nome: 'músicas (nova sequência antes do intervalo)', janelaMs: al.janelaMs };
                        qtdViolada = qtdAudio;
                    } else {
                        // lote permitido: começa o intervalo (síncrono, antes de qualquer await) e avisa
                        loteAudioAte.set(idUser, agora + al.intervaloMs);
                        loteCompleto = true;
                    }
                } else if (qtdAudio === al.tamanho - 1 && agora < (loteAudioAte.get(idUser) || 0) &&
                           agora >= (avisoParAudioAte.get(idUser) || 0)) {
                    // durante o intervalo: mandou 2 seguidas -> avisa para esperar antes da próxima (1x por janela)
                    avisoParAudioAte.set(idUser, agora + al.janelaMs);
                    avisoPar = true;
                }
            }
            // Espera entre músicas: outra música antes de fechar a janela é apagada; insistir remove
            if (!violada && tipoHist === 'audio' && CONFIG.audioEspera?.enabled && !punidoAgora) {
                const ae = CONFIG.audioEspera;
                const est = audioEstado.get(idUser);
                if (!est || agora - est.ok >= ae.janelaMs) {
                    audioEstado.set(idUser, { ok: agora, strikes: 0 });
                } else {
                    // música antes de fechar a janela: sempre apaga e avisa; se vier outra logo em seguida, remove
                    const seguida = !!est.ultimaApagada && agora - est.ultimaApagada <= ae.seguidasMs;
                    est.ultimaApagada = agora;
                    est.strikes++;
                    if (seguida) {
                        violada = { nome: 'músicas seguidas ignorando o aviso de espera', janelaMs: ae.janelaMs };
                        qtdViolada = est.strikes + 1;
                    } else {
                        esperaApagar = true;
                        esperaRestanteMs = est.ok + ae.janelaMs - agora;
                    }
                }
            }
            if (esperaApagar) return await apagarMusicaEspera(sock, msg, groupJid, user, idUser, ownerNumbers, esperaRestanteMs);

            // Aviso de espera entre músicas (1x por janela)
            if (!violada && tipoHist === 'audio' && CONFIG.audioAviso?.enabled) {
                const aa = CONFIG.audioAviso;
                const qtdAudio = lista.filter(e => e.tipo === 'audio' && agora - e.t <= aa.janelaMs).length;
                if (qtdAudio >= aa.avisarNaQtd && agora >= (avisoEsperaAudioAte.get(idUser) || 0)) {
                    avisoEsperaAudioAte.set(idUser, agora + aa.janelaMs);
                    avisoEspera = true;
                }
            }
            if (!violada) {
                if (loteCompleto && !punidoAgora) avisarLoteAudio(sock, msg, groupJid, user, idUser, ownerNumbers);
                if (avisoPar && !punidoAgora) avisarLoteAudio(sock, msg, groupJid, user, idUser, ownerNumbers, 'par');
                if (avisoEspera && !punidoAgora) avisarEsperaAudio(sock, msg, groupJid, user, idUser, ownerNumbers);
                return saiSemPunir();
            }
        }

        // ---- Daqui para baixo só chega quem cometeu infração ----
        const motivoDbg = gatilho || (violada ? `${qtdViolada} ${violada.nome}` : '?');
        dbg(`INFRAÇÃO detectada de ${user}: ${motivoDbg}`);

        // Whitelist / donos (confere número normal e o alternativo, caso o ID venha como @lid)
        const livres = new Set([...CONFIG.whitelist, ...ownerNumbers].map(soNumero));
        if (livres.has(soNumero(user)) || (msg.key.participantAlt && livres.has(soNumero(msg.key.participantAlt)))) {
            dbg(`infração IGNORADA: ${user} está na whitelist / é dono (OWNER_NUMBERS).`);
            return false;
        }

        // Admins nunca são punidos (metadados ficam em cache por 60s)
        const meta = await getMeta(sock, groupJid);
        if (ehAdmin(meta, user) || (msg.key.participantAlt && ehAdmin(meta, msg.key.participantAlt))) {
            dbg(`infração IGNORADA: ${user} é ADMIN do grupo. Teste com um número que não seja admin.`);
            return false;
        }

        // Rechecagem: outra mensagem em paralelo pode ter punido a pessoa enquanto esperávamos
        if (reanalisar) {
            // outra mensagem em paralelo já puniu de novo (removidoEm foi reiniciado)
            if (removidoEm.get(idUser) !== remInicial) return apagarSobra();
        } else if (checarPunido()) {
            return apagarSobra();
        }

        if (!botEhAdmin(sock, meta)) {
            if (Date.now() - (avisoSemAdmin.get(groupJid) || 0) > 60000) {
                avisoSemAdmin.set(groupJid, Date.now());
                console.log(`[antiflood] infração em ${groupJid} mas o bot não é admin, não consigo remover.`);
            }
            return false;
        }

        const segundos = violada ? Math.round(violada.janelaMs / 1000) : 0;
        const resumo = (gatilho ? gatilho : `${qtdViolada} ${violada.nome} em ${segundos}s`) +
            (reanalisar ? ' (reincidiu durante o bloqueio)' : '');
        const titulo = gat?.titulo || 'SPAM/FLOOD';

        // Modo teste: só registra no console, não pune ninguém
        if (CONFIG.modoTeste) {
            console.log(`[antiflood][TESTE] seria punido: ${user} em ${groupJid} -> ${titulo}: ${resumo}`);
            if (!gatilho) historico.delete(idUser);
            return false;
        }

        // Infração leve ("#algo" desconhecido, convite configurado como 'apagar'): só apaga a mensagem
        if (gat?.acao === 'apagar') {
            console.log(`[antiflood] mensagem apagada de ${user} em ${groupJid}: ${resumo}`);
            if (CONFIG.apagarMensagens) enfileirarDelete(sock, groupJid, lista.map(e => e.key));
            return true;
        }

        // A partir daqui tudo é síncrono até marcar como punido (evita remoção duplicada)
        punidos.set(idUser, agora + CONFIG.bloqueioPosRemocaoMs);
        avisadosPunido.delete(idUser); // nova punição = pode avisar de novo
        removidoEm.delete(idUser);
        audioEstado.delete(idUser);
        const keys = lista.map(e => e.key);
        historico.delete(idUser);

        // Descobre o telefone real ANTES de remover (depois da remoção o metadata não tem mais o cara)
        const { digits: telefone, ehLid } = resolverTelefone(meta, user, msg);
        const quando = dataHora();

        // Trava/convite/comando: apaga a mensagem logo de cara (antes de remover) para sumir o mais rápido possível
        if (gatilho && CONFIG.apagarMensagens) enfileirarDelete(sock, groupJid, keys);

        // 1) Remove primeiro (mais rápido). Se falhar (ex.: a pessoa já saiu), segue mesmo assim:
        //    o bot já confirmou que é admin, então o mais provável é que ela tenha saído sozinha.
        try {
            await sock.groupParticipantsUpdate(groupJid, [user], 'remove');
            console.log(`[antiflood] ${user} removido de ${groupJid} (${resumo})`);
        } catch (err) {
            console.error('[antiflood] falha ao remover (seguindo com a limpeza):', err.message);
        }
        removidoEm.set(idUser, Date.now());

        // 2) Apaga as mensagens do flood (fila lenta em segundo plano)
        if (!gatilho && CONFIG.apagarMensagens) enfileirarDelete(sock, groupJid, keys);

        // 3) Blacklist com motivo (mesma tabela do #addlista) - só roda se adicionarBlacklist estiver true
        let blacklistOk = false;
        if (CONFIG.adicionarBlacklist) {
            try {
                if (ehLid) {
                    console.warn(`[antiflood] telefone de ${user} não encontrado; salvando o ID @lid na blacklist.`);
                }
                const motivo = `🚫 ${titulo} (auto): ${resumo} - ${quando}`;
                const retorno = await addToBlacklist(telefone, motivo);
                // addToBlacklist não lança erro: devolve texto. "Erro" no texto = falhou.
                blacklistOk = !String(retorno).includes('❌');
                if (!blacklistOk) console.error('[antiflood] blacklist retornou erro:', retorno);
            } catch (err) {
                console.error('[antiflood] erro ao gravar na blacklist:', err.message);
            }
        }

        // 4) Aviso no grupo
        if (CONFIG.avisarNoGrupo) {
            try {
                await sock.sendMessage(groupJid, {
                    text:
                        `🚫 @${soNumero(user)} foi removido(a)` +
                        `${blacklistOk ? ' e adicionado(a) à *blacklist*' : ''} ` +
                        `por *${titulo}*: ${resumo}.`,
                    mentions: [user],
                });
            } catch (_) { /* ignora */ }
        }

        // 5) Aviso para os admins (grupo de admins)
        if (CONFIG.grupoAvisoAdmins && CONFIG.grupoAvisoAdmins !== groupJid) {
            try {
                await sock.sendMessage(CONFIG.grupoAvisoAdmins, {
                    text:
                        `🚨 *ALERTA DE SEGURANÇA*\n\n` +
                        `👤 Número: ${telefone}${ehLid ? ' (ID @lid, telefone não disponível)' : ''}\n` +
                        `👥 Grupo: ${meta.subject || groupJid}\n` +
                        `📌 Motivo: ${titulo} - ${resumo}\n` +
                        `🕒 ${quando}\n` +
                        `📋 Blacklist: ${blacklistOk ? '✅ adicionado' : CONFIG.adicionarBlacklist ? '⚠️ falhou (veja o log)' : 'desativada (apenas removido)'}` +
                        `${blacklistOk ? `\n\nPara desfazer: #remlista ${telefone}` : ''}`,
                });
            } catch (_) { /* ignora */ }
        }

        return true;
    } catch (err) {
        console.error('[antiflood] erro:', err.message);
        return false;
    }
}

// Limpeza periódica pra não vazar memória
setInterval(() => {
    const agora = Date.now();
    for (const [k, lista] of historico) {
        if (!lista.length || agora - lista[lista.length - 1].t > MAX_JANELA) historico.delete(k);
    }
    for (const [k, exp] of punidos) {
        if (agora > exp) { punidos.delete(k); avisadosPunido.delete(k); removidoEm.delete(k); }
    }
    for (const [k, v] of cacheMeta) if (agora - v.t > 120000) cacheMeta.delete(k);
    for (const [k, ate] of loteAudioAte) if (agora > ate) loteAudioAte.delete(k);
    for (const [k, ate] of avisoParAudioAte) if (agora > ate) avisoParAudioAte.delete(k);
    for (const [k, ate] of avisoEsperaAudioAte) if (agora > ate) avisoEsperaAudioAte.delete(k);
    for (const [k, e] of audioEstado) if (agora - e.ok > (CONFIG.audioEspera?.janelaMs || 20000) * 3) audioEstado.delete(k);
}, 60000).unref();