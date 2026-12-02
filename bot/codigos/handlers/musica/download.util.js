// 🛡️ YOUTUBE DOWNLOADER - COMPATÍVEL COM WINDOWS E TERMUX
import ytSearch from 'yt-search';
import { promises as fs, existsSync, copyFileSync } from 'fs';
import { tmpdir, homedir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const urlCache = new Map();
const CACHE_DURATION = 10 * 60 * 1000;

// 🎚️ FORMATO DE ÁUDIO: SEMPRE MP3
const FORMATO_AUDIO = 'mp3';
const QUALIDADE_MP3 = '128K';

// 🍪 AUTENTICAÇÃO DO YOUTUBE (resolve "Sign in to confirm you're not a bot")
//
// Ordem de escolha:
//   1) cookies.txt (YTDLP_COOKIES_FILE, ao lado deste arquivo, raiz do projeto,
//      pasta atual ou ~/cookies.txt)
//   2) Navegador, SOMENTE se YTDLP_COOKIES_BROWSER estiver definido
//   3) Sem nada: roda sem cookies
//
// Variáveis de ambiente opcionais:
//   YTDLP_COOKIES_FILE=/caminho/cookies.txt
//   YTDLP_COOKIES_BROWSER=firefox   (vazio = não usa navegador)
//   YTDLP_JS_RUNTIME=deno           (runtime JS p/ desafios do YouTube; vazio = padrão do yt-dlp)
//   YTDLP_REMOTE_COMPONENTS=ejs:github  (só se o pacote yt-dlp-ejs NÃO estiver instalado; vazio = não usa)
//
// IMPORTANTE: instale/atualize com  pip install -U "yt-dlp[default]"
// (o [default] traz o yt-dlp-ejs, que resolve os desafios JS do YouTube)
function detectarCookiesFile() {
    const candidatos = [
        join(__dirname, 'cookies.txt'),                   // bot/codigos/handlers/musica/cookies.txt
        join(__dirname, '..', '..', '..', '..', 'cookies.txt'), // raiz do projeto
        join(process.cwd(), 'cookies.txt'),
        join(homedir(), 'cookies.txt')
    ];
    return candidatos.find(p => existsSync(p)) || '';
}

const COOKIES_ORIGINAL = (process.env.YTDLP_COOKIES_FILE || '').trim() || detectarCookiesFile();

// O yt-dlp reescreve o arquivo de cookies ao terminar. Usamos uma cópia
// temporária para evitar erro de permissão e não corromper o original.
let COOKIES_FILE = '';
if (COOKIES_ORIGINAL) {
    try {
        COOKIES_FILE = join(tmpdir(), `ytdlp_cookies_${randomBytes(4).toString('hex')}.txt`);
        copyFileSync(COOKIES_ORIGINAL, COOKIES_FILE);
    } catch (e) {
        console.error(`⚠️ [AUTH] Não consegui copiar o cookies (${e.message}). Usando o original.`);
        COOKIES_FILE = COOKIES_ORIGINAL;
    }
}

// ✅ Navegador só é usado se você pedir explicitamente (antes, no Windows,
// o padrão era 'firefox', o que podia quebrar o download sem aviso).
const COOKIES_BROWSER = (process.env.YTDLP_COOKIES_BROWSER || '').trim();

// Runtime JS: vazio = o yt-dlp escolhe sozinho (Deno por padrão).
// Forçar 'node' quebra quando o Node é antigo (yt-dlp marca como "unsupported").
const JS_RUNTIME = process.env.YTDLP_JS_RUNTIME !== undefined
    ? process.env.YTDLP_JS_RUNTIME.trim()
    : '';

// Componentes remotos (baixa o solver do GitHub). Só use se o yt-dlp-ejs não estiver instalado.
const REMOTE_COMPONENTS = (process.env.YTDLP_REMOTE_COMPONENTS || '').trim();

// Mostra uma vez, na inicialização, qual modo de autenticação será usado
if (COOKIES_ORIGINAL) {
    console.log(`🍪 [AUTH] Usando cookies.txt: ${COOKIES_ORIGINAL}`);
} else if (COOKIES_BROWSER) {
    console.log(`🍪 [AUTH] Usando cookies do navegador: ${COOKIES_BROWSER}`);
} else {
    console.log('🍪 [AUTH] Sem cookies. Procurei em:');
    console.log(`   - ${join(__dirname, 'cookies.txt')}`);
    console.log(`   - ${join(__dirname, '..', '..', '..', '..', 'cookies.txt')}`);
    console.log(`   - ${join(process.cwd(), 'cookies.txt')}`);
    console.log(`   - ${join(homedir(), 'cookies.txt')}`);
}

// Argumentos de autenticação + solver de desafios JS do YouTube
function argsAutenticacao() {
    const args = [];

    if (COOKIES_FILE) {
        args.push('--cookies', COOKIES_FILE);
    } else if (COOKIES_BROWSER) {
        args.push('--cookies-from-browser', COOKIES_BROWSER);
    }

    // Runtime JS (só se definido; vazio = padrão do yt-dlp)
    if (JS_RUNTIME) {
        args.push('--js-runtimes', JS_RUNTIME);
    }

    // Solver remoto (só se definido; o pacote yt-dlp-ejs já cobre isso)
    if (REMOTE_COMPONENTS) {
        args.push('--remote-components', REMOTE_COMPONENTS);
    }

    return args;
}

// 🕐 DELAY HUMANO
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let lastDownloadTime = 0;

// 📊 ESTATÍSTICAS
let stats = {
    success: 0,
    fail: 0,
    totalDownloads: 0
};

// 🔍 VERIFICAR SE YT-DLP ESTÁ INSTALADO
async function verificarYtDlp() {
    try {
        const { stdout } = await execFileAsync('yt-dlp', ['--version']);
        console.log(`✅ yt-dlp encontrado: ${stdout.trim()}`);
        return true;
    } catch (err) {
        throw new Error(
            '❌ yt-dlp não encontrado!\n' +
            'Instale no Termux com:\n' +
            '  pkg install python ffmpeg\n' +
            '  pip install -U "yt-dlp[default]"'
        );
    }
}

function isYouTubeUrl(url) {
    return url.includes('youtube.com') || url.includes('youtu.be');
}

// 🚫 Erro de bot-check / login (não adianta repetir)
function isErroDeLogin(msg) {
    return msg.includes('Sign in to confirm');
}

// 🔎 Extrai do erro do yt-dlp só as linhas úteis (ERROR / WARNING sobre desafios)
function resumirErroYtDlp(err) {
    const texto = `${err?.stderr || ''}\n${err?.message || ''}`;
    const linhas = texto
        .split('\n')
        .map(l => l.trim())
        .filter(l => /^ERROR:|challenge|JS runtime|ffmpeg|ffprobe|HTTP Error|Unable to|Video unavailable|age/i.test(l));
    return linhas.slice(0, 6).join(' | ') || (err?.message || 'erro desconhecido').slice(0, 300);
}

// 🔎 BUSCA 1: biblioteca yt-search (rápida, mas quebra quando o YouTube muda)
async function buscarComYtSearch(termo) {
    const resultados = await ytSearch(termo);

    if (!resultados?.videos?.length) {
        throw new Error('yt-search não retornou vídeos.');
    }

    const video = resultados.videos[0];
    return {
        url: video.url,
        info: {
            titulo: video.title,
            autor: video.author?.name || video.author || 'Desconhecido',
            duracao: video.duration?.seconds || video.timestamp || 0,
            thumbnailUrl: video.thumbnail || video.image,
            url: video.url
        }
    };
}

// 🔎 BUSCA 2 (FALLBACK): o próprio yt-dlp, o mesmo método que funcionou no teste manual
async function buscarComYtDlp(termo) {
    const args = [
        `ytsearch1:${termo}`,
        '--flat-playlist',
        '--dump-json',
        '--no-warnings',
        '--playlist-end', '1'
    ];

    const { stdout } = await execFileAsync('yt-dlp', args, {
        maxBuffer: 50 * 1024 * 1024,
        timeout: 60 * 1000
    });

    const primeiraLinha = stdout.split('\n').map(l => l.trim()).find(Boolean);
    if (!primeiraLinha) {
        throw new Error('yt-dlp não retornou resultados.');
    }

    const data = JSON.parse(primeiraLinha);
    if (!data?.id) {
        throw new Error('yt-dlp retornou resultado sem id.');
    }

    const url = data.url && /^https?:\/\//.test(data.url)
        ? data.url
        : `https://www.youtube.com/watch?v=${data.id}`;

    return {
        url,
        info: {
            titulo: data.title || termo,
            autor: data.uploader || data.channel || 'Desconhecido',
            duracao: data.duration || 0,
            thumbnailUrl: `https://i.ytimg.com/vi/${data.id}/hqdefault.jpg`,
            url
        }
    };
}

// 🔍 BUSCAR MÚSICA POR NOME (yt-search primeiro, yt-dlp como reserva)
export async function buscarUrlPorNome(termo) {
    const cacheKey = termo.toLowerCase().trim();
    const cached = urlCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        console.log(`⚡ [CACHE] "${termo}"`);
        return { url: cached.url, info: cached.info };
    }

    const inicio = Date.now();
    console.log(`🔍 [BUSCA] "${termo}"`);

    let resultado = null;

    // Tentativa 1: yt-search
    try {
        resultado = await buscarComYtSearch(termo);
        console.log(`✅ [BUSCA] yt-search OK em ${Date.now() - inicio}ms`);
    } catch (err1) {
        console.error(`⚠️ [BUSCA] yt-search falhou: ${err1.message}`);
        console.log('🔄 [BUSCA] Tentando via yt-dlp (ytsearch1)...');

        // Tentativa 2: yt-dlp
        try {
            await verificarYtDlp();
            resultado = await buscarComYtDlp(termo);
            console.log(`✅ [BUSCA] yt-dlp OK em ${Date.now() - inicio}ms`);
        } catch (err2) {
            console.error(`❌ [BUSCA] yt-dlp também falhou: ${resumirErroYtDlp(err2)}`);
            throw new Error(
                `Não foi possível encontrar: ${termo} ` +
                `(yt-search: ${err1.message} | yt-dlp: ${resumirErroYtDlp(err2)})`
            );
        }
    }

    urlCache.set(cacheKey, { url: resultado.url, info: resultado.info, timestamp: Date.now() });
    return resultado;
}

async function resolverUrl(input) {
    if (isYouTubeUrl(input)) {
        return { url: input, info: null };
    }
    return await buscarUrlPorNome(input);
}

// 📋 OBTER INFORMAÇÕES DA MÚSICA
export async function obterDadosMusica(url) {
    try {
        await verificarYtDlp();

        const inicio = Date.now();
        let urlResolvida, infoCache;

        if (typeof url === 'string') {
            const resultado = await resolverUrl(url);
            urlResolvida = resultado.url;
            infoCache = resultado.info;
        } else {
            urlResolvida = url.url;
            infoCache = url.info;
        }

        if (infoCache) {
            console.log(`✅ [INFO-CACHE] ${Date.now() - inicio}ms`);
            return infoCache;
        }

        const args = [
            urlResolvida,
            '--dump-json',
            '--no-warnings',
            '--no-playlist',
            '--skip-download',
            '--referer', 'https://www.youtube.com/',

            // 🍪 AUTENTICAÇÃO (cookies + runtime JS + solver)
            ...argsAutenticacao()
        ];

        const { stdout } = await execFileAsync('yt-dlp', args, {
            maxBuffer: 50 * 1024 * 1024
        });
        const data = JSON.parse(stdout);

        console.log(`✅ [INFO-YTDLP] ${Date.now() - inicio}ms`);
        return {
            titulo: data.title,
            autor: data.uploader || data.channel || 'Desconhecido',
            duracao: data.duration || 0,
            url: data.webpage_url,
            thumbnailUrl: data.thumbnail
        };
    } catch (err) {
        throw new Error(`Erro ao obter informações: ${resumirErroYtDlp(err)}`);
    }
}

// 🎵 DOWNLOAD (SEMPRE MP3) COM ANTI-DETECÇÃO
async function baixarComYtDlp(urlResolvida, tentativa = 1) {
    let tempFile = null;
    const formato = FORMATO_AUDIO;

    try {
        await verificarYtDlp();

        // 🕐 RATE LIMITING
        const now = Date.now();
        const timeSinceLastDownload = now - lastDownloadTime;
        if (timeSinceLastDownload < 3000) {
            const delayNeeded = 3000 - timeSinceLastDownload;
            console.log(`⏳ Aguardando ${(delayNeeded / 1000).toFixed(1)}s (anti-detecção)...`);
            await sleep(delayNeeded);
        }
        lastDownloadTime = Date.now();

        const inicioYtDlp = Date.now();
        console.log(`🔄 [YT-DLP] Tentativa ${tentativa}/3 - Iniciando download (${formato})...`);

        // Arquivo final será <base>.mp3 (o yt-dlp troca %(ext)s após a conversão)
        const randomId = randomBytes(8).toString('hex');
        const baseFile = join(tmpdir(), `music_${randomId}`);
        tempFile = `${baseFile}.${formato}`;

        // 🎵 ESTRATÉGIA DE FORMATO DE ORIGEM (COM FALLBACK)
        // O yt-dlp sempre converte o resultado para MP3 depois.
        const formatStrategies = [
            'bestaudio/best',
            'bestaudio[ext=m4a]/bestaudio[ext=mp4]/bestaudio',
            'best'
        ];

        const formatStrategy = formatStrategies[Math.min(tentativa - 1, formatStrategies.length - 1)];
        console.log(`🎵 [FORMATO] Estratégia ${tentativa}: ${formatStrategy}`);

        const args = [
            urlResolvida,
            '--format', formatStrategy,
            '--no-playlist',
            '--no-warnings',
            '--extractor-retries', '10',
            '--retries', '10',
            '--fragment-retries', '10',

            // 🛡️ REFERER
            '--referer', 'https://www.youtube.com/',

            // 🍪 AUTENTICAÇÃO (cookies + runtime JS + solver)
            ...argsAutenticacao(),

            // 🎧 EXTRAIR ÁUDIO E CONVERTER PARA MP3 (-x é obrigatório p/ --audio-format)
            '-x',
            '--audio-format', formato,
            '--audio-quality', QUALIDADE_MP3,
            '--postprocessor-args', 'ffmpeg:-ac 2 -ar 48000',

            // ⚡ PERFORMANCE
            '--concurrent-fragments', '5',
            '--buffer-size', '512K',
            '--http-chunk-size', '512K',
            '--socket-timeout', '30',

            '--output', `${baseFile}.%(ext)s`
        ];

        // Executar yt-dlp diretamente
        await execFileAsync('yt-dlp', args, {
            maxBuffer: 50 * 1024 * 1024 // 50MB buffer
        });

        const buffer = await fs.readFile(tempFile);

        // 🔎 CONFERE SE O ARQUIVO É MESMO MP3 (ID3 ou byte de sincronia FF Ex)
        const cabecalho = buffer.subarray(0, 3).toString('latin1');
        const ehMp3 = cabecalho === 'ID3' || (buffer[0] === 0xFF && (buffer[1] & 0xE0) === 0xE0);
        console.log(`🔎 [ARQUIVO] mp3 válido: ${ehMp3 ? '✅' : '⚠️'}`);

        const tempoYtDlp = Date.now() - inicioYtDlp;
        const tamanhoMB = (buffer.length / 1024 / 1024).toFixed(2);

        console.log(`✅ [YT-DLP] ${(tempoYtDlp / 1000).toFixed(1)}s (${tamanhoMB}MB)`);
        stats.success++;
        stats.totalDownloads++;

        return { buffer, metodo: 'yt-dlp', formato };
    } catch (err) {
        console.error(`❌ [YT-DLP] Tentativa ${tentativa} falhou: ${resumirErroYtDlp(err)}`);

        // 🍪 BOT-CHECK: repetir só piora o bloqueio, aborta na hora
        if (isErroDeLogin(err.message) || isErroDeLogin(err.stderr || '')) {
            if (COOKIES_ORIGINAL) {
                console.error(`🍪 [DICA] O YouTube pediu login mesmo com cookies. O arquivo ${COOKIES_ORIGINAL} provavelmente expirou: exporte um cookies.txt novo (de preferência de uma aba anônima, em youtube.com/robots.txt).`);
            } else if (COOKIES_BROWSER) {
                console.error(`🍪 [DICA] O YouTube pediu login. Verifique se o ${COOKIES_BROWSER} está logado no YouTube.`);
            } else {
                console.error('🍪 [DICA] O YouTube pediu login. Coloque um cookies.txt em bot/codigos/handlers/musica/ (ou na raiz do projeto) e reinicie o bot.');
            }
            stats.fail++;
            const e = new Error(err.message);
            e.botCheck = true;
            throw e;
        }

        if (err.message.includes('could not find') && err.message.includes('cookies database')) {
            console.error('🍪 [DICA] O navegador de cookies não existe neste sistema. Use YTDLP_COOKIES_BROWSER= (vazio) ou um cookies.txt.');
        }

        // 🧩 DESAFIOS JS DO YOUTUBE: yt-dlp desatualizado ou sem solver/runtime
        const textoErro = `${err.stderr || ''}\n${err.message || ''}`;
        if (/challenge|page needs to be reloaded|Signature solving failed|No supported JavaScript runtime/i.test(textoErro)) {
            console.error('🧩 [DICA] Falha nos desafios JS do YouTube. Atualize com: pip install -U "yt-dlp[default]" e rode: yt-dlp --rm-cache-dir. Confira também se há um runtime JS (deno ou node recente).');
        }

        // 🎵 PROBLEMA DE FORMATO
        if (err.message.includes('Requested format is not available') && tentativa < 3) {
            console.log('🔄 Tentando formato alternativo...');
            await sleep(1000);
            return await baixarComYtDlp(urlResolvida, tentativa + 1);
        }

        if (tentativa >= 3) {
            stats.fail++;
            throw err;
        }

        // Retry genérico
        console.log(`⏳ Aguardando ${tentativa * 2}s antes de tentar novamente...`);
        await sleep(tentativa * 2000);
        return await baixarComYtDlp(urlResolvida, tentativa + 1);
    } finally {
        if (tempFile) {
            try { await fs.unlink(tempFile); } catch {}
        }
    }
}

// 🎯 DOWNLOAD DE MÚSICA (MP3)
export async function baixarMusicaBuffer(url) {
    try {
        const inicioTotal = Date.now();

        let urlResolvida;
        if (typeof url === 'string') {
            if (isYouTubeUrl(url)) {
                urlResolvida = url;
            } else {
                const resultado = await resolverUrl(url);
                urlResolvida = resultado.url;
            }
        } else if (typeof url === 'object' && url.url) {
            urlResolvida = url.url;
        } else {
            urlResolvida = String(url);
        }

        if (typeof urlResolvida !== 'string' || !isYouTubeUrl(urlResolvida)) {
            throw new Error(`URL inválida: ${urlResolvida}`);
        }

        console.log(`🔗 [DEBUG] URL final: ${urlResolvida}`);

        const result = await baixarComYtDlp(urlResolvida);
        console.log(`✅ [TOTAL] ${(Date.now() - inicioTotal) / 1000}s`);
        return result;
    } catch (err) {
        console.error(`❌ [DOWNLOAD] Erro: ${resumirErroYtDlp(err)}`);
        const e = new Error(`Falha no download: ${resumirErroYtDlp(err)}`);
        e.botCheck = err.botCheck || isErroDeLogin(err.message);
        throw e;
    }
}

// 🎵 DOWNLOAD COM INFORMAÇÕES
export async function baixarMusicaComInfo(url) {
    const inicio = Date.now();

    try {
        let urlFinal, infoCache;

        if (typeof url === 'string') {
            const resultado = await resolverUrl(url);
            urlFinal = resultado.url;
            infoCache = resultado.info;
        } else if (typeof url === 'object' && url.url) {
            urlFinal = url.url;
            infoCache = url.info;
        } else {
            urlFinal = String(url);
            infoCache = null;
        }

        const downloadResult = await baixarMusicaBuffer(urlFinal);

        const tempoTotal = (Date.now() - inicio) / 1000;
        console.log(`✅ [COMPLETO] ${tempoTotal.toFixed(1)}s | Formato: ${downloadResult.formato} ${QUALIDADE_MP3}`);

        if (stats.totalDownloads % 10 === 0 && stats.totalDownloads > 0) {
            console.log(`📊 [STATS] ${JSON.stringify(obterEstatisticas(), null, 2)}`);
        }

        return {
            buffer: downloadResult.buffer,
            formato: downloadResult.formato,
            metodo: downloadResult.metodo,
            info: infoCache || { titulo: 'Desconhecido', autor: 'Desconhecido' }
        };
    } catch (err) {
        const e = new Error(`Falha: ${err.message}`);
        e.botCheck = err.botCheck || isErroDeLogin(err.message);
        throw e;
    }
}

// 📊 OBTER ESTATÍSTICAS
export function obterEstatisticas() {
    return {
        ...stats,
        taxaSucesso: stats.totalDownloads > 0
            ? ((stats.success / stats.totalDownloads) * 100).toFixed(1) + '%'
            : '0%'
    };
}

// 🧹 CLEANUP
export async function cleanup() {
    urlCache.clear();
    if (COOKIES_FILE && COOKIES_FILE !== COOKIES_ORIGINAL) {
        try { await fs.unlink(COOKIES_FILE); } catch {}
    }
    console.log('🧹 Recursos limpos');
    console.log('📊 Estatísticas finais:', obterEstatisticas());
}

// 🧹 LIMPEZA DE CACHE
setInterval(() => {
    const now = Date.now();
    for (const [key, value] of urlCache.entries()) {
        if (now - value.timestamp > CACHE_DURATION) {
            urlCache.delete(key);
        }
    }
}, CACHE_DURATION);