// bot/codigos/handlers/command/brincadeiraacorrentados/config.js
// Configurações da Brincadeira dos Acorrentados

// grupo onde a brincadeira acontece (inscrições, pedidos, #aceito...)
export const GRUPO_PRINCIPAL = '120363412511975026@g.us';

// salinha de acompanhamento (moderação): recebe a lista fixada, os registros e o status dos desafios
export const GRUPO_MODERACAO = '120363431190694771@g.us';

// sala dos check-ins do dia (#acorrentados + foto/vídeo) e da lista "POSTAGENS DO DIA".
// Por enquanto é a mesma salinha; para separar, troque pelo ID de outro grupo (o bot precisa estar nele).
export const GRUPO_CHECKIN = GRUPO_MODERACAO;

// grupos onde os comandos da brincadeira funcionam
export const GRUPOS_PERMITIDOS = [GRUPO_PRINCIPAL];

// para onde vai a lista fixada automática (principal + salinha de acompanhamento)
export const GRUPOS_LISTA_FIXADA = [GRUPO_PRINCIPAL, GRUPO_MODERACAO];

export const CONFIG = {
    ATIVA: true,                                  // false = desliga todos os comandos dos acorrentados
    DC_MINIMO: 250,                               // DCs mínimos para se inscrever (sem máximo)
    DIAS_ACORRENTADOS: 4,                         // duração da corrente (a dupla é desfeita sozinha depois disso)
    PEDIDO_VALIDADE_MS: 24 * 60 * 60 * 1000,      // pedido expira em 24h
    VERIFICAR_FIM_MS: 60 * 1000,                  // de quanto em quanto tempo o bot confere se alguma corrente acabou
    SOMENTE_GRUPOS_PERMITIDOS: true,              // false = funciona em qualquer grupo
    LIMITE_DESAFIOS: 6,                           // máximo de desafios (1 a 6)
};