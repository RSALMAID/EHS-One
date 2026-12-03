/**
 * Dimensionamento da CIPA (NR-05, Quadro I) e do SESMT (NR-04, Anexo II), pelo grau de risco
 * e pelo número de empregados. São tabelas de referência: confira sempre o texto vigente.
 */

export const FONTE_NR05 =
  "https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/seguranca-e-saude-no-trabalho/sst-portarias/2021/portaria-mtp-n-o-422-altera-a-nr-5.pdf";
export const FONTE_NR04 =
  "https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/seguranca-e-saude-no-trabalho/sst-portarias/2022/portaria-mtp-no-2-318-de-3-de-agosto-de-2022-nova-nr-04.pdf";

type Grau = 1 | 2 | 3 | 4;
export const ehGrau = (g: unknown): g is Grau => g === 1 || g === 2 || g === 3 || g === 4;

/* ------------------------------ CIPA (NR-05) ------------------------------ */

// Faixas: 0-19, 20-29, 30-50, 51-80, 81-100, 101-120, 121-140, 141-300, 301-500, 501-1000,
// 1001-2500, 2501-5000, 5001-10000. Acima de 10.000: para cada grupo de 2.500, acrescentar.
const LIMITES_CIPA = [19, 29, 50, 80, 100, 120, 140, 300, 500, 1000, 2500, 5000, 10000];
const CIPA: Record<Grau, { efetivos: number[]; suplentes: number[]; extra: [number, number] }> = {
  1: { efetivos: [0, 0, 0, 0, 1, 1, 1, 1, 2, 4, 5, 6, 8], suplentes: [0, 0, 0, 0, 1, 1, 1, 1, 2, 3, 4, 5, 6], extra: [1, 1] },
  2: { efetivos: [0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 8, 10], suplentes: [0, 0, 0, 1, 1, 1, 1, 2, 3, 4, 5, 6, 8], extra: [1, 1] },
  3: { efetivos: [0, 1, 1, 2, 2, 2, 3, 4, 5, 6, 8, 10, 12], suplentes: [0, 1, 1, 1, 1, 1, 2, 2, 4, 4, 6, 8, 8], extra: [2, 2] },
  4: { efetivos: [0, 1, 2, 3, 3, 4, 4, 4, 5, 6, 9, 11, 13], suplentes: [0, 1, 1, 2, 2, 2, 2, 3, 4, 5, 7, 8, 10], extra: [2, 2] },
};

export type DimensionamentoCipa =
  | { tipo: "cipa"; efetivos: number; suplentes: number }
  | { tipo: "representante" };

/**
 * Número de representantes dos empregados (efetivos e suplentes). A organização indica o mesmo
 * número de representantes dela. Fora do Quadro I: nomear um representante (NR-05, item 5.4.13).
 */
export function dimensionarCipa(grau: Grau, empregados: number): DimensionamentoCipa {
  const t = CIPA[grau];
  let efetivos: number;
  let suplentes: number;
  if (empregados > 10000) {
    const grupos = Math.floor((empregados - 10000) / 2500);
    efetivos = t.efetivos[12] + grupos * t.extra[0];
    suplentes = t.suplentes[12] + grupos * t.extra[1];
  } else {
    const i = LIMITES_CIPA.findIndex((lim) => empregados <= lim);
    efetivos = t.efetivos[i];
    suplentes = t.suplentes[i];
  }
  return efetivos ? { tipo: "cipa", efetivos, suplentes } : { tipo: "representante" };
}

/* ------------------------------ SESMT (NR-04) ----------------------------- */

export type FuncaoSesmt =
  | "tecnico_seguranca"
  | "engenheiro_seguranca"
  | "auxiliar_enfermagem"
  | "enfermeiro_trabalho"
  | "medico_trabalho";

// Faixas: 50-100, 101-250, 251-500, 501-1000, 1001-2000, 2001-3500, 3501-5000, e a coluna
// "acima de 5.000, para cada grupo de 4.000 ou fração acima de 2.000".
// Valor "p" = tempo parcial; "e" = auxiliar de enfermagem que pode ser trocado por enfermeiro em tempo parcial.
type Cel = number | "p" | "e";
const LIMITES_SESMT = [100, 250, 500, 1000, 2000, 3500, 5000];
const SESMT: Record<Grau, Record<FuncaoSesmt, Cel[]>> = {
  1: {
    tecnico_seguranca: [0, 0, 0, 1, 1, 1, 2, 1],
    engenheiro_seguranca: [0, 0, 0, 0, 0, "p", 1, "p"],
    auxiliar_enfermagem: [0, 0, 0, 0, 0, "e", 1, 1],
    enfermeiro_trabalho: [0, 0, 0, 0, 0, 0, "p", 0],
    medico_trabalho: [0, 0, 0, 0, "p", "p", 1, "p"],
  },
  2: {
    tecnico_seguranca: [0, 0, 0, 1, 1, 2, 5, 1],
    engenheiro_seguranca: [0, 0, 0, 0, "p", 1, 1, "p"],
    auxiliar_enfermagem: [0, 0, 0, 0, "e", "e", 1, 1],
    enfermeiro_trabalho: [0, 0, 0, 0, 0, 0, 1, 0],
    medico_trabalho: [0, 0, 0, 0, "p", 1, 1, 1],
  },
  3: {
    tecnico_seguranca: [0, 1, 2, 3, 4, 6, 8, 3],
    engenheiro_seguranca: [0, 0, 0, "p", 1, 1, 2, 1],
    auxiliar_enfermagem: [0, 0, 0, 0, "e", 1, 1, 1],
    enfermeiro_trabalho: [0, 0, 0, 0, 0, 1, 1, 0],
    medico_trabalho: [0, 0, 0, "p", 1, 1, 2, 1],
  },
  4: {
    tecnico_seguranca: [1, 2, 3, 4, 5, 8, 10, 3],
    engenheiro_seguranca: [0, "p", "p", 1, 1, 2, 3, 1],
    auxiliar_enfermagem: [0, 0, 0, "e", "e", 1, 1, 1],
    enfermeiro_trabalho: [0, 0, 0, 0, 0, 1, 1, 0],
    medico_trabalho: [0, "p", "p", 1, 1, 2, 3, 1],
  },
};

export type ExigenciaSesmt = { funcao: FuncaoSesmt; quantidade: number; parcial: boolean; trocaPorEnfermeiro: boolean };

const valor = (c: Cel) => (c === 0 ? 0 : typeof c === "number" ? c : 1);

/** Profissionais exigidos. Lista vazia: abaixo de 50 empregados ou fora do Anexo II. */
export function dimensionarSesmt(grau: Grau, empregados: number): ExigenciaSesmt[] {
  if (empregados < 50) return [];
  const t = SESMT[grau];
  const funcoes = Object.keys(t) as FuncaoSesmt[];
  if (empregados <= 5000) {
    const i = LIMITES_SESMT.findIndex((lim) => empregados <= lim);
    return funcoes
      .map((f) => ({ funcao: f, quantidade: valor(t[f][i]), parcial: t[f][i] === "p", trocaPorEnfermeiro: t[f][i] === "e" }))
      .filter((e) => e.quantidade > 0);
  }
  // Acima de 5.000: a faixa de 3.501 a 5.000 mais cada grupo de 4.000 ou fração acima de 2.000.
  const resto = empregados - 5000;
  const grupos = Math.floor(resto / 4000) + (resto % 4000 > 2000 ? 1 : 0);
  return funcoes
    .map((f) => {
      const base = t[f][6];
      const extra = t[f][7];
      return {
        funcao: f,
        quantidade: valor(base) + grupos * valor(extra),
        parcial: base === "p" && grupos === 0,
        trocaPorEnfermeiro: false,
      };
    })
    .filter((e) => e.quantidade > 0);
}
