import { describe, expect, it } from "vitest";
import { faixaDe, matrizPadrao, textoFaixas } from "@/lib/matriz";

describe("matriz de risco da empresa", () => {
  it("5x5 padrão: limites de cada faixa", () => {
    const m = matrizPadrao(5);
    expect(faixaDe(m, 4).nome).toBe("Baixo");
    expect(faixaDe(m, 5).nome).toBe("Moderado");
    expect(faixaDe(m, 9).nome).toBe("Moderado");
    expect(faixaDe(m, 10).nome).toBe("Alto");
    expect(faixaDe(m, 17).nome).toBe("Crítico");
    expect(faixaDe(m, 25).ultima).toBe(true);
  });
  it("3x3 e 4x4", () => {
    expect(faixaDe(matrizPadrao(3), 6).nome).toBe("Alto");
    expect(faixaDe(matrizPadrao(3), 2).nome).toBe("Baixo");
    expect(faixaDe(matrizPadrao(4), 12).nome).toBe("Crítico");
    expect(faixaDe(matrizPadrao(4), 11).nome).toBe("Alto");
  });
  it("tamanho inválido vira 5x5 e a matriz padrão não é da empresa", () => {
    const m = matrizPadrao(7);
    expect(m.size).toBe(5);
    expect(m.configurada).toBe(false);
  });
  it("nível vazio fica na faixa mais baixa", () => {
    expect(faixaDe(matrizPadrao(5), null).indice).toBe(0);
  });
  it("texto das faixas", () => {
    expect(textoFaixas(matrizPadrao(5))).toBe("Baixo 1–4 · Moderado 5–9 · Alto 10–16 · Crítico 17–25");
  });
});
