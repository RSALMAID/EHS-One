import { describe, expect, it, vi } from "vitest";

// O módulo lê o banco por funções que não são usadas aqui.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { fmt, pct, taxa } = await import("@/lib/indicadores");

describe("TF e TG (NBR 14280)", () => {
  it("TF = acidentes × 1.000.000 ÷ horas", () => {
    expect(taxa(1, 21120)).toBeCloseTo(47.348, 2);
    expect(taxa(3, 1_000_000)).toBe(3);
  });
  it("TG = dias × 1.000.000 ÷ horas", () => {
    expect(taxa(6, 21120)).toBeCloseTo(284.09, 1);
  });
  it("sem horas não há taxa", () => {
    expect(taxa(2, null)).toBeNull();
    expect(taxa(2, 0)).toBeNull();
  });
  it("formata em português", () => {
    expect(fmt(47.348)).toBe("47,35");
    expect(fmt(21120, 0)).toBe("21.120");
    expect(fmt(null)).toBe("—");
  });
  it("percentual inteiro, sem base é nulo", () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(2, 3)).toBe(67);
    expect(pct(0, 0)).toBeNull();
  });
});
