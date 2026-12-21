// bot/codigos/handlers/command/amigosecretodamas/config.js
// Configurações do Amigo Secreto Damas da Night (Natal e Ano Novo)

// grupo onde as inscrições e o sorteio acontecem (troque se for outro grupo)
export const GRUPO_PRINCIPAL = '120363412511975026@g.us';

// grupo de acompanhamento "check-in de natal": recebe a lista de inscritos fixada, os presentes
// enviados (#pnatal), as mensagens de Natal (#cnatal) e as listas (enviaram / pendentes).
// COLOQUE AQUI O ID DO GRUPO (termina em @g.us). Vazio = não envia nada para lá.
export const GRUPO_CHECKIN = '120363432603558197@g.us';

// grupos onde os comandos funcionam
export const GRUPOS_PERMITIDOS = [GRUPO_PRINCIPAL];

// para onde vai a lista de inscritos fixada automática.
// Hoje: grupo principal + check-in. Só no check-in: [GRUPO_CHECKIN]
export const GRUPOS_LISTA_FIXADA = [GRUPO_PRINCIPAL, GRUPO_CHECKIN].filter(Boolean);

// Os dois amigos secretos. Para desligar um deles: ativo: false.
// A data em que o sorteio LIBERA fica no banco (#asdata). Aqui ficam inscrição, fim do #tirar e troca.
// Datas no formato ISO com fuso de Fortaleza (-03:00).
export const EVENTOS = {
    natal: {
        chave: 'natal',
        nome: 'AMIGO SECRETO DE NATAL',
        emoji: '🎄',
        ativo: true,
        inscricaoAte: '2026-12-21T19:00:00-03:00', // último momento para se inscrever (21/12 às 19h)
        sorteioAte: '2026-12-21T23:59:00-03:00',   // último momento para usar #sn / #tirar (null = sem limite)
        dataTroca: '2026-12-23T21:00:00-03:00',    // dia 23 às 21h: dinâmica, revelação e entrega dos presentes
    },
    anonovo: {
        chave: 'anonovo',
        nome: 'AMIGO SECRETO DE ANO NOVO',
        emoji: '🎆',
        ativo: true,
        inscricaoAte: '2026-12-28T23:59:00-03:00',
        sorteioAte: null,
        dataTroca: '2026-12-31T22:00:00-03:00',
    },
};

// apelidos aceitos depois do comando (ex.: #insc natal | #las ano)
export const ALIASES_EVENTO = {
    natal: 'natal',
    xmas: 'natal',
    anonovo: 'anonovo',
    ano: 'anonovo',
    reveillon: 'anonovo',
    revelion: 'anonovo',
};

export const CONFIG = {
    ATIVA: true,                          // false = desliga todos os comandos
    DC_MINIMO: 250,                       // DCs mínimos para se inscrever
    MIN_PARTICIPANTES: 3,                 // mínimo de pessoas para poder sortear
    BLOQUEAR_INSCRICAO_APOS_PRAZO: true,  // true = não aceita inscrição depois de "inscricaoAte"
    SOMENTE_GRUPOS_PERMITIDOS: true,      // false = funciona em qualquer grupo
    PAUSA_SUSPENSE_MS: 2500,              // tempo entre as frases de suspense
};