import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role =
  | "proprietario"
  | "admin_ehs"
  | "gestor"
  | "trabalhador"
  | "medico"
  | "consultor"
  | "executivo"
  | "contratada"
  /** Só consulta a Gestão; o banco recusa qualquer gravação (0052). */
  | "auditor";

/** Situação comercial da empresa (0051). trial e piloto valem até trialEndsAt. */
export type StatusEmpresa = "trial" | "piloto" | "ativo" | "suspenso" | "cancelado";

export const NOME_STATUS: Record<StatusEmpresa | "vencido", string> = {
  trial: "Teste",
  piloto: "Piloto",
  ativo: "Ativo",
  suspenso: "Suspenso",
  cancelado: "Cancelado",
  vencido: "Prazo vencido",
};

export type CurrentOrg = {
  id: string;
  name: string;
  plan: string;
  trialEndsAt: string;
  status: StatusEmpresa;
  role: Role;
  /** Ficha de trabalhador ligada a este login nesta empresa (para o Meu EHS). */
  workerId: string | null;
};

/**
 * Perfis que usam a área de Gestão. O trabalhador usa só o Meu EHS; o executivo, só o Painel.
 * O perfil "contratada" ficou sem tela na V1 (o portal de terceiros foi retirado).
 */
export function ehEquipe(role: Role) {
  return role !== "trabalhador" && role !== "executivo" && role !== "contratada";
}

/** Quem pode abrir o Painel: a equipe e o executivo. */
export function vePainel(role: Role) {
  return ehEquipe(role) || role === "executivo";
}

/** Perfis que cada um pode convidar para a equipe (o banco confere de novo pela RLS). */
export function perfisConvidaveis(role: Role): Role[] {
  if (role === "proprietario") return ["admin_ehs", "gestor", "auditor", "consultor", "executivo"];
  if (role === "admin_ehs" || role === "gestor") return ["gestor"];
  return [];
}

/** Perfis que só entram com a verificação em duas etapas (MFA). */
export function exigeMfa(role: Role) {
  return role === "proprietario" || role === "admin_ehs";
}

/** Tela inicial de cada perfil. */
export function inicioDoPerfil(role: Role) {
  if (ehEquipe(role)) return "/app";
  return role === "executivo" ? "/painel" : "/meu";
}

/**
 * Usuário logado, conferido no servidor de login do Supabase uma vez por requisição
 * (antes cada layout, página e ação perguntava de novo).
 */
export const usuarioLogado = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Empresa ativa do usuário logado. No MVP é a primeira em que ele é membro;
 * o perfil Consultor (V2) ganhará a troca de empresa na barra superior.
 */
export const requireOrg = cache(async (): Promise<CurrentOrg> => {
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) redirect("/entrar");

  // Se o site for publicado antes de rodar o 0051, a coluna status ainda não existe: lê sem ela.
  const buscar = async () => {
    const r = await supabase
      .from("memberships")
      .select("role, organizations(id, name, plan, trial_ends_at, status)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (r.error?.code !== "42703") return r;
    return supabase
      .from("memberships")
      .select("role, organizations(id, name, plan, trial_ends_at)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
  };
  // A ficha de trabalhador é buscada junto, em paralelo, para não somar mais uma ida ao banco.
  const buscarFichas = () => supabase.from("workers").select("id, organization_id").eq("user_id", user.id);
  const [primeira, fichas] = await Promise.all([buscar(), buscarFichas()]);
  let { data, error } = primeira;
  let minhasFichas = fichas.data;
  if (!error && !data) {
    // Primeiro acesso de quem foi convidado: aceita o convite e tenta de novo.
    const { data: aceitos } = await supabase.rpc("accept_invitations");
    if (aceitos) [{ data, error }, { data: minhasFichas }] = await Promise.all([buscar(), buscarFichas()]);
  }

  const org = data?.organizations as unknown as
    | { id: string; name: string; plan: string; trial_ends_at: string; status?: StatusEmpresa }
    | null
    | undefined;
  if (error) {
    // Sem isto, uma falha de permissão parecia "sem empresa" e o cadastro
    // voltava em loop para /onboarding.
    console.error("Falha ao ler a empresa do usuário:", error);
    redirect(
      `/onboarding?erro=${encodeURIComponent(
        `O banco recusou a leitura da sua empresa (${error.message}). ` +
          "Rode o arquivo supabase/migrations/0002_permissoes.sql no SQL Editor do Supabase.",
      )}`,
    );
  }
  if (!data || !org) redirect("/onboarding");

  const ficha = (minhasFichas ?? []).find((f) => f.organization_id === org.id);

  return {
    id: org.id,
    name: org.name,
    plan: org.plan,
    trialEndsAt: org.trial_ends_at,
    status: org.status ?? (org.plan === "teste" ? "trial" : "ativo"),
    role: data.role as Role,
    workerId: ficha?.id ?? null,
  };
});

export function trialDaysLeft(trialEndsAt: string): number {
  const ms = new Date(trialEndsAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

type ComSituacao = Pick<CurrentOrg, "status" | "trialEndsAt">;

/** Situação efetiva (igual a org_situacao no banco): teste ou piloto fora do prazo = "vencido". */
export function situacao(org: ComSituacao): StatusEmpresa | "vencido" {
  if ((org.status === "trial" || org.status === "piloto") && new Date(org.trialEndsAt).getTime() < Date.now()) {
    return "vencido";
  }
  return org.status;
}

/** Prazo vencido, empresa suspensa ou cancelada: só a tela do plano abre (o banco também bloqueia). */
export function empresaBloqueada(org: ComSituacao) {
  const s = situacao(org);
  return s === "vencido" || s === "suspenso" || s === "cancelado";
}
