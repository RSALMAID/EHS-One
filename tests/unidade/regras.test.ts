import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encerrada, prazo } from "@/lib/acoes";
import { numeroApr, numeroPt, situacaoApr, situacaoPt } from "@/lib/apr";
import { situacaoCa } from "@/lib/caepi";
import { dataBR, somarDias, somarMeses } from "@/lib/datas";
import { calcularPendencias, type Item } from "@/lib/epi";
import { atrasado } from "@/lib/eventoFluxo";
import { prazoInvestigacaoDias } from "@/lib/eventos";
import { voltaSegura } from "@/lib/form";
import { checkSupabaseEnv } from "@/lib/supabase/env";

// Relógio fixo: 10/06/2026 12:00 em Brasília.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-10T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("eventos", () => {
  it("prazo de investigação: 7, 15 ou 30 dias (igual ao banco)", () => {
    expect(prazoInvestigacaoDias("acidente_com_afastamento", 1, 5)).toBe(7);
    expect(prazoInvestigacaoDias("quase_acidente", 5, 5)).toBe(7); // severidade máxima da matriz
    expect(prazoInvestigacaoDias("quase_acidente", 3, 3)).toBe(7);
    expect(prazoInvestigacaoDias("acidente_sem_afastamento", 2, 5)).toBe(15);
    expect(prazoInvestigacaoDias("ambiental", null, 5)).toBe(15);
    expect(prazoInvestigacaoDias("desvio_seguranca", 2, 5)).toBe(30);
  });
  it("atrasado só se aberto e com prazo vencido", () => {
    expect(atrasado("em_investigacao", "2026-06-09")).toBe(true);
    expect(atrasado("em_investigacao", "2026-06-10")).toBe(false);
    expect(atrasado("concluido", "2026-01-01")).toBe(false);
    expect(atrasado("relatado", null)).toBe(false);
  });
});

describe("APR e PT", () => {
  it("aprovada ou em execução com validade vencida aparece como Expirada", () => {
    expect(situacaoApr("em_execucao", "2026-06-10T14:00:00Z")).toBe("expirada");
    expect(situacaoApr("aprovada", "2026-06-11T00:00:00Z")).toBe("aprovada");
    expect(situacaoApr("encerrada", "2026-01-01T00:00:00Z")).toBe("encerrada");
    expect(situacaoApr("rascunho", null)).toBe("rascunho");
  });
  it("PT liberada ou suspensa com fim vencido aparece como Expirada", () => {
    expect(situacaoPt("liberada", "2026-06-10T14:59:00Z")).toBe("expirada");
    expect(situacaoPt("suspensa", "2026-06-10T14:59:00Z")).toBe("expirada");
    expect(situacaoPt("liberada", "2026-06-10T18:00:00Z")).toBe("liberada");
    expect(situacaoPt("encerrada", "2026-01-01T00:00:00Z")).toBe("encerrada");
  });
  it("numeração", () => {
    expect(numeroApr(7)).toBe("APR-0007");
    expect(numeroPt(123)).toBe("PT-0123");
  });
});

describe("EPI", () => {
  const hoje = new Date("2026-06-10T15:00:00Z");
  it("situação do CA (igual à função ca_situacao do banco)", () => {
    expect(situacaoCa("", "2027-01-01", null, hoje)).toBe("sem_ca");
    expect(situacaoCa("12345", null, null, hoje)).toBe("sem_validade");
    expect(situacaoCa("12345", "2026-06-09", null, hoje)).toBe("vencido");
    expect(situacaoCa("12345", "2026-06-10", null, hoje)).toBe("vence_30");
    expect(situacaoCa("12345", "2026-07-01", null, hoje)).toBe("vence_30");
    expect(situacaoCa("12345", "2026-08-01", null, hoje)).toBe("valido");
  });
  it("catálogo CAEPI manda sobre a validade digitada", () => {
    expect(situacaoCa("12345", "2030-01-01", { valid_until: "2026-01-01", status: "VÁLIDO" }, hoje)).toBe("vencido");
    expect(situacaoCa("12345", "2030-01-01", { valid_until: "2030-01-01", status: "cancelado" }, hoje)).toBe("cancelado");
    expect(situacaoCa("12345", null, { valid_until: null, status: "SUSPENSO" }, hoje)).toBe("suspenso");
  });
  it("pendências: falta do EPI do cargo e troca vencendo em até 15 dias", () => {
    const item = (id: string, troca: number | null, ativo = true): Item => ({
      id, name: id, ca_number: "1", ca_valid_until: null, replacement_days: troca, stock: 1, active: ativo,
    });
    const itens = [item("luva", 30), item("oculos", 90), item("velho", 10, false)];
    const t = { id: "t1", full_name: "Trabalhador Fictício", job_role_id: "cargo" };
    const sem = { id: "t2", full_name: "Sem cargo", job_role_id: null };
    const obrig = ["luva", "oculos", "velho"].map((i) => ({ ppe_item_id: i, job_role_id: "cargo" }));
    const p = calcularPendencias([t, sem], itens, obrig, [
      { ppe_item_id: "luva", worker_id: "t1", delivered_on: "2026-05-20" }, // vence 19/06: dentro de 15 dias
      { ppe_item_id: "luva", worker_id: "t1", delivered_on: "2026-01-01" }, // entrega antiga é ignorada
    ]);
    expect(p.map((x) => `${x.tipo}:${x.item.id}`).sort()).toEqual(["falta:oculos", "troca:luva"]);
    expect(p.find((x) => x.tipo === "troca")?.vence).toBe("2026-06-19");
  });
});

describe("ações", () => {
  it("semáforo do prazo", () => {
    expect(prazo("2026-06-09", "em_andamento").texto).toBe("Atrasada");
    expect(prazo("2026-06-17", "aberta").texto).toBe("Vence em até 7 dias");
    expect(prazo("2026-06-30", "aberta").texto).toBe("No prazo");
    expect(prazo(null, "aberta").texto).toBe("Sem prazo");
    expect(prazo("2026-01-01", "aguardando_validacao").texto).toBe("Aguardando validação");
    expect(prazo("2026-01-01", "concluida").cor).toBe("bg-emerald-500");
  });
  it("encerrada = concluída ou cancelada", () => {
    expect(encerrada("concluida") && encerrada("cancelada")).toBe(true);
    expect(encerrada("aguardando_validacao")).toBe(false);
  });
});

describe("datas", () => {
  it("somar dias e meses (fim de mês) e formato brasileiro", () => {
    expect(somarDias("2026-02-27", 2)).toBe("2026-03-01");
    expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(somarMeses("2024-01-31", 1)).toBe("2024-02-29");
    expect(dataBR("2026-06-10T10:00:00Z")).toBe("10/06/2026");
    expect(dataBR(null)).toBe("—");
  });
});

describe("segurança", () => {
  it("volta só para telas do próprio sistema", () => {
    expect(voltaSegura("/app/acoes/todas?status=atrasadas", "/app")).toBe("/app/acoes/todas?status=atrasadas");
    expect(voltaSegura("/meu/apr", "/meu")).toBe("/meu/apr");
    expect(voltaSegura("https://site-malicioso.example", "/app")).toBe("/app");
    expect(voltaSegura("//site-malicioso.example", "/app")).toBe("/app");
    expect(voltaSegura("/app/../admin", "/app")).toBe("/app");
    expect(voltaSegura("/admin", "/app")).toBe("/app");
    expect(voltaSegura("/app?x=<script>", "/app/eventos")).toBe("/app/eventos");
    expect(voltaSegura(null, "/meu")).toBe("/meu");
  });
  it("configuração do Supabase: recusa chave secreta e http fora do computador local", () => {
    const testar = (url: string, chave: string) => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", chave);
      const r = checkSupabaseEnv();
      vi.unstubAllEnvs();
      return r;
    };
    expect(testar("https://abc.supabase.co/rest/v1/", "eyJabc").ok).toBe(true);
    expect(testar("http://127.0.0.1:54321", "eyJabc").ok).toBe(true);
    expect(testar("http://abc.supabase.co", "eyJabc").ok).toBe(false);
    expect(testar("https://abc.supabase.co", "sb_secret_123").ok).toBe(false);
    expect(testar("", "eyJabc").ok).toBe(false);
  });
});
