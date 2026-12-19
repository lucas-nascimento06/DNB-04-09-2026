// bot/codigos/handlers/command/amigosecretodamas/casais.js
// Pares fixos do sorteio ("X tira Y") e a montagem do sorteio respeitando esses pares.

import { embaralhar } from './utils.js';

// eventos em que os pares valem
export const EVENTOS_CASAIS = ['natal'];

// [quem tira, número, quem é tirado, número]  (formato 55DDDNÚMERO)
export const CASAIS_FIXOS = [
    ['Lucas Nascimento', '5521972337640', 'Denise', '554187903471'],
    ['Denise', '554187903471', 'Lucas Nascimento', '5521972337640'],

    ['Zé', '5533984186825', 'Antônia', '5543998377453'],
    ['Roberta', '5511919810681', 'Zé', '5533984186825'],

    ['Vitória', '5538997353076', 'Fênix', '5511990203897'],
    ['Kawan', '5531989680587', 'Vitória', '5538997353076'],

    ['Herry', '5588994825195', 'Roberta', '5511919810681'],

    ['Ana', '5535999640879', 'Luiza', '556191970014'],
    ['Luiza', '556191970014', 'Ana', '5535999640879'],

    ['Shalon', '5544984267518', 'Rafael', '+55 11 91339-5452'],
    ['Rafael', '+55 11 91339-5452', 'Shalon', '5544984267518'],

    ['Priscila', '5563984974736', 'Daniel', '5521996433590'],
    ['Dino', '558894558927', 'Priscila', '5563984974736'],

    ['Jaqueline', '5511948053692', 'Bombom', '5571991115825'],
    ['Yato', '5591991432547', 'Jaqueline', '5511948053692'],
    ['Dr Bianca', '5591992139262', 'Yato', '5591991432547'],

    ['Fênix', '5511990203897', 'Vinnie', '5577998035355'],

    ['Juliane', '5518988178143', 'Rudney', '5567998333607'],
    ['Mustang', '5575998544627', 'Juliane', '5518988178143'],

    ['Juh Miranda', '5517991174258', 'Loren Labouttiere', '5521979051895'],
    ['Sidi', '556492951687', 'Juh Miranda', '5517991174258'],

    ['Nego', '5511985912146', 'Gugu', '5586994438974'],
    ['Hellaynne', '5599981760752', 'Nego', '5511985912146'],

    ['Ina', '5516996508872', 'Helton', '5581997248630'],
    ['Helton', '5581997248630', 'Ina', '5516996508872'],

    ['Jonas Tartaruga', '5565999137381', 'Drica', '5586995464536'],
    ['Drica', '5586995464536', 'Jonas Tartaruga', '5565999137381'],

    ['Paula', '558398759516', 'Estrela', '558589936185'],
    ['Estrela', '558589936185', 'Paula', '558398759516'],
];

// número sem o 9 depois do DDD, para comparar "5511999999999" com "551199999999"
const canon = (v) => {
    let n = String(v || '').replace(/\D/g, '');
    if (n.startsWith('55') && n.length === 13) n = n.slice(0, 4) + n.slice(5);
    return n;
};

// ids = user_id de todos os inscritos | regras = [{ user_id, alvo_user_id }]
// Retorna [[quemTira, quemTirou], ...]. Só usa uma regra se os dois estão inscritos.
export function montarSorteio(ids, regras) {
    const porCanon = new Map(ids.map((id) => [canon(id), id]));

    const proximo = new Map();   // a -> b (fixo)
    const temEntrada = new Set(); // b já é alvo de alguém
    for (const r of regras) {
        const a = porCanon.get(canon(r.user_id));
        const b = porCanon.get(canon(r.alvo_user_id));
        if (!a || !b || a === b || proximo.has(a) || temEntrada.has(b)) continue;
        proximo.set(a, b);
        temEntrada.add(b);
    }

    const visto = new Set();
    const abertos = []; // correntes (inclui quem não tem regra, como corrente de 1)
    const ciclos = [];  // grupos fechados (ex.: Lucas <-> Denise)

    for (const id of ids) {
        if (temEntrada.has(id)) continue; // não é começo de corrente
        const bloco = [];
        let c = id;
        while (c && !visto.has(c)) { visto.add(c); bloco.push(c); c = proximo.get(c); }
        abertos.push(bloco);
    }
    for (const id of ids) {
        if (visto.has(id)) continue;
        const ciclo = [];
        let c = id;
        while (!visto.has(c)) { visto.add(c); ciclo.push(c); c = proximo.get(c); }
        ciclos.push(ciclo);
    }

    // só sobrou 1 pessoa livre: ela tiraria a si mesma. Abre um ciclo fixo para encaixar.
    if (abertos.length === 1 && abertos[0].length === 1 && ciclos.length) {
        console.warn('[amigosecreto] sorteio: abrindo um ciclo fixo para não sobrar ninguém sozinho');
        abertos.push(ciclos.pop());
    }

    const pares = [];
    const blocos = embaralhar(abertos);
    blocos.forEach((b, i) => {
        for (let j = 0; j < b.length - 1; j++) pares.push([b[j], b[j + 1]]);
        pares.push([b[b.length - 1], blocos[(i + 1) % blocos.length][0]]);
    });
    for (const ciclo of ciclos) {
        ciclo.forEach((u, i) => pares.push([u, ciclo[(i + 1) % ciclo.length]]));
    }
    return pares;
}