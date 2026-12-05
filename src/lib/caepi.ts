/**
 * Relatório de CAs do CAEPI (gov.br), CSV com ";" e aspas, uma linha por CA × laudo.
 * Agrupa por número de CA no formato que a função importar_cas (SQL 0056) recebe.
 */
export type CaCatalogo = {
  ca: string;
  validade: string | null;
  situacao: string;
  cnpj: string;
  fabricante: string;
  natureza: string;
  equipamento: string;
  descricao: string;
  marca: string;
  referencia: string;
  cor: string;
  aprovado: string;
  restricao: string;
  norma: string;
};

// Colunas obrigatórias do relatório (cabeçalho original do CAEPI).
const COLUNAS = {
  ca: "NR REGISTRO CA",
  validade: "DATA DE VALIDADE",
  situacao: "SITUACAO",
  cnpj: "CNPJ",
  fabricante: "RAZAO SOCIAL",
  natureza: "NATUREZA",
  equipamento: "EQUIPAMENTO",
  descricao: "DESCRICAO EQUIPAMENTO",
  marca: "MARCA CA",
  referencia: "REFERENCIA",
  cor: "COR",
  aprovado: "APROVADO PARA LAUDO",
  restricao: "RESTRICAO LAUDO",
  norma: "NORMA",
} as const;

/** Lê um CSV com separador ";" e campos entre aspas (aspas duplas escapadas por ""). */
export function lerCsv(texto: string, sep = ";"): string[][] {
  const t = texto.replace(/^\uFEFF+/, "");
  const linhas: string[][] = [];
  let linha: string[] = [];
  let i = 0;
  const n = t.length;
  while (i < n) {
    let campo: string;
    if (t[i] === '"') {
      // campo entre aspas: vai até a aspa que não é seguida de outra aspa
      let j = i + 1;
      let partes = "";
      for (;;) {
        const k = t.indexOf('"', j);
        if (k < 0) {
          partes += t.slice(j);
          j = n;
          break;
        }
        partes += t.slice(j, k);
        if (t[k + 1] === '"') {
          partes += '"';
          j = k + 2;
        } else {
          j = k + 1;
          break;
        }
      }
      campo = partes;
      i = j;
    } else {
      let j = i;
      while (j < n && t[j] !== sep && t[j] !== "\n" && t[j] !== "\r") j++;
      campo = t.slice(i, j);
      i = j;
    }
    linha.push(campo);
    if (i >= n) break;
    if (t[i] === sep) {
      i++;
      continue;
    }
    // fim de linha (\r\n, \n ou \r)
    if (t[i] === "\r" && t[i + 1] === "\n") i++;
    i++;
    if (linha.length > 1 || linha[0] !== "") linhas.push(linha);
    linha = [];
  }
  if (linha.length > 1 || (linha.length === 1 && linha[0] !== "")) linhas.push(linha);
  return linhas;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();

/** dd/mm/aaaa → aaaa-mm-dd. */
function dataIso(s: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const juntar = (v: string[]) => v.join(" | ");

/** Converte o relatório em uma lista de CAs (um por número). Lança erro se o cabeçalho não for o do CAEPI. */
export function casDoRelatorio(texto: string): CaCatalogo[] {
  const linhas = lerCsv(texto);
  if (!linhas.length) throw new Error("Arquivo vazio.");
  const cab = linhas[0].map(semAcento);
  const pos = Object.fromEntries(
    Object.entries(COLUNAS).map(([k, nome]) => [k, cab.indexOf(nome)]),
  ) as Record<keyof typeof COLUNAS, number>;
  const faltam = Object.entries(pos).filter(([, i]) => i < 0).map(([k]) => COLUNAS[k as keyof typeof COLUNAS]);
  if (faltam.length) throw new Error(`O arquivo não tem as colunas do relatório do CAEPI: ${faltam.join(", ")}.`);

  const porCa = new Map<string, { base: string[]; aprovado: string[]; restricao: string[]; norma: string[] }>();
  for (const l of linhas.slice(1)) {
    const ca = (l[pos.ca] ?? "").trim();
    if (!/^\d{1,7}$/.test(ca)) continue;
    let g = porCa.get(ca);
    if (!g) {
      g = { base: l, aprovado: [], restricao: [], norma: [] };
      porCa.set(ca, g);
    }
    for (const [k, lista] of [["aprovado", g.aprovado], ["restricao", g.restricao], ["norma", g.norma]] as const) {
      const v = (l[pos[k]] ?? "").trim();
      if (v && !lista.includes(v)) lista.push(v);
    }
  }
  return [...porCa.entries()].map(([ca, g]) => {
    const v = (k: keyof typeof COLUNAS) => (g.base[pos[k]] ?? "").trim();
    return {
      ca,
      validade: dataIso(v("validade")),
      situacao: v("situacao"),
      cnpj: v("cnpj"),
      fabricante: v("fabricante"),
      natureza: v("natureza"),
      equipamento: v("equipamento"),
      descricao: v("descricao").slice(0, 3000),
      marca: v("marca"),
      referencia: v("referencia"),
      cor: v("cor"),
      aprovado: juntar(g.aprovado).slice(0, 4000),
      restricao: juntar(g.restricao).slice(0, 1000),
      norma: juntar(g.norma).slice(0, 1000),
    };
  });
}

/** Categoria da NR-6 (Anexo I) sugerida pelo nome do equipamento no CAEPI. */
export function categoriaSugerida(equipamento: string | null | undefined): string {
  const e = semAcento(equipamento ?? "");
  if (/CINTURAO|TALABARTE|TRAVA-?QUEDA|DISPOSITIVO DE ANCORAGEM|ABSORVEDOR/.test(e)) return "quedas";
  if (/CAPACETE|CAPUZ|BALACLAVA/.test(e)) return "cabeca";
  if (/AUDITIVO/.test(e)) return "auditiva";
  if (/RESPIRADOR|RESPIRATORI|PECA SEMIFACIAL|PECA FACIAL|FILTRO|MASCARA AUTONOMA|LINHA DE AR/.test(e)) return "respiratoria";
  if (/OCULOS|PROTETOR FACIAL|MASCARA DE SOLDA|VISEIRA/.test(e)) return "olhos_face";
  if (/LUVA|CREME|MANGA|MANGOTE|DEDEIRA|BRACADEIRA/.test(e)) return "membros_superiores";
  if (/CALCADO|BOTINA|BOTA|SAPATO|PERNEIRA|MEIA|CALCA/.test(e)) return "membros_inferiores";
  if (/MACACAO|CONJUNTO|VESTIMENTA DE CORPO INTEIRO/.test(e)) return "corpo_inteiro";
  if (/VESTIMENTA|AVENTAL|JAQUETA|COLETE|CAMISA/.test(e)) return "tronco";
  return "outros";
}

export const CATEGORIAS_EPI: Record<string, string> = {
  cabeca: "Cabeça",
  olhos_face: "Olhos e face",
  auditiva: "Auditiva",
  respiratoria: "Respiratória",
  tronco: "Tronco",
  membros_superiores: "Membros superiores",
  membros_inferiores: "Membros inferiores",
  corpo_inteiro: "Corpo inteiro",
  quedas: "Proteção contra quedas",
  outros: "Outros",
};

export const SITUACAO_CA: Record<string, { texto: string; cor: string }> = {
  valido: { texto: "CA válido", cor: "bg-emerald-100 text-emerald-900" },
  vence_30: { texto: "CA vence em 30 dias", cor: "bg-amber-100 text-amber-900" },
  vencido: { texto: "CA vencido", cor: "bg-red-100 text-red-900" },
  cancelado: { texto: "CA cancelado", cor: "bg-red-100 text-red-900" },
  suspenso: { texto: "CA suspenso", cor: "bg-red-100 text-red-900" },
  sem_validade: { texto: "Sem validade do CA", cor: "bg-slate-100 text-slate-700" },
  sem_ca: { texto: "Sem CA", cor: "bg-slate-100 text-slate-700" },
};

/** Mesma regra da função ca_situacao do banco, para a tela. */
export function situacaoCa(
  ca: string | null | undefined,
  validade: string | null | undefined,
  catalogo?: { valid_until: string | null; status: string | null } | null,
  hoje = new Date(),
): string {
  if (!ca?.trim()) return "sem_ca";
  const st = catalogo?.status?.toUpperCase();
  if (st === "CANCELADO" || st === "SUSPENSO") return st.toLowerCase();
  const v = catalogo?.valid_until ?? validade;
  if (!v) return "sem_validade";
  const d = new Date(`${v}T23:59:59`);
  if (d < hoje) return "vencido";
  if (d.getTime() - hoje.getTime() < 30 * 86400000) return "vence_30";
  return "valido";
}
