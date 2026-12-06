/** Nomes das tabelas no Histórico, na língua de quem usa o sistema. */
export const NOME_TABELA: Record<string, string> = {
  organizations: "Empresa",
  organization_modules: "Módulos da empresa",
  memberships: "Equipe com acesso",
  invitations: "Convite",
  member_capabilities: "Permissão",
  units: "Unidade",
  sectors: "Setor",
  job_roles: "Cargo",
  workers: "Trabalhador",
  processes: "PGR: processo",
  activities: "PGR: atividade",
  risks: "PGR: risco",
  risk_job_roles: "PGR: risco por cargo",
  risk_matrices: "PGR: matriz de risco",
  ppe_risks: "EPI x risco do PGR",
  pgr_revisions: "PGR: revisão do inventário",
  action_plans: "Plano de ação",
  actions: "Ação",
  action_evidences: "Evidência de ação",
  action_due_changes: "Ação: mudança de prazo",
  hht_records: "Horas trabalhadas (HHT)",
  ppe_items: "EPI",
  ppe_deliveries: "Entrega de EPI",
  ppe_job_roles: "EPI por cargo",
  events: "Evento ou desvio",
  event_files: "Foto de evento",
  event_investigations: "Investigação",
  event_causes: "Causa",
  aprs: "APR",
  apr_steps: "APR: etapa",
  apr_revisions: "APR: versão finalizada",
  apr_public_links: "APR: consulta pública (QR)",
  apr_settings: "APR: validade da empresa",
  work_permits: "Permissão de trabalho",
  permit_checks: "PT: checklist",
  permit_gas_readings: "PT: medição de gás",
  task_signatures: "Assinatura APR/PT",
  record_signatures: "Assinatura",
  checklist_templates: "Modelo de checklist",
  checklist_items: "Item de checklist",
  inspections: "Checklist",
  inspection_answers: "Resposta de checklist",
  inspection_signatures: "Assinatura de checklist",
};

export const OPERACAO: Record<string, string> = { INSERT: "Incluiu", UPDATE: "Alterou", DELETE: "Excluiu" };

export const TIPO_ACESSO: Record<string, string> = {
  login: "Entrou no sistema",
  exportacao: "Exportou",
  foto: "Abriu fotos",
  qr_publico: "Consulta pública da APR (QR)",
};

/** Tabelas que o banco deixa restaurar pelo histórico (as demais têm caminho próprio ou não se apagam). */
const NAO_RESTAURA = new Set([
  "organizations", "memberships", "invitations", "organization_modules", "workers", "apr_revisions",
  "apr_public_links", "record_signatures", "task_signatures", "inspection_signatures",
]);
export const restauravel = (tabela: string) => !NAO_RESTAURA.has(tabela);

/** Campos que mudaram numa alteração (sem as datas automáticas). */
export function camposAlterados(antes: Record<string, unknown> | null, depois: Record<string, unknown> | null) {
  if (!antes || !depois) return [];
  return Object.keys(depois).filter(
    (k) => !["updated_at", "created_at"].includes(k) && JSON.stringify(antes[k]) !== JSON.stringify(depois[k]),
  );
}

/** Resumo curto do registro: o primeiro campo de texto que o identifica. */
export function resumo(d: Record<string, unknown> | null) {
  if (!d) return "";
  for (const k of ["full_name", "name", "title", "description", "question", "email", "file_name", "module_code"]) {
    const v = d[k];
    if (typeof v === "string" && v.trim()) return v.length > 80 ? `${v.slice(0, 80)}…` : v;
  }
  if (typeof d.number === "number") return `nº ${d.number}`;
  return "";
}
