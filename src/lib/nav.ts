import {
  BriefcaseBusiness,
  Building2,
  ChartColumn,
  Clock,
  History,
  ClipboardCheck,
  CreditCard,
  FileKey,
  FileWarning,
  HardHat,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Network,
  Settings2,
  ShieldAlert,
  Siren,
  Users,
} from "lucide-react";

export type NavItem = { label: string; href?: string; phase: "MVP" | "V2" | "Premium"; module?: string; icon: LucideIcon };
/** `oculto`: não aparece no menu nem nos cartões do Início (continua valendo para o caminho no topo e para a busca do administrador).
 *  `admin`: só aparece para quem tem perfil administrador. */
export type NavGroup = { title: string; items: NavItem[]; oculto?: boolean; admin?: boolean };

// Módulos da V1 comercial: PGR, APR, PT, Checklists, EPI, Eventos, Plano de ação, Indicadores e Administração.
export const NAV: NavGroup[] = [
  {
    title: "Início",
    items: [
      { label: "Início", href: "/app", phase: "MVP", icon: LayoutDashboard },
      { label: "Plano de ação", href: "/app/acoes", phase: "MVP", module: "acoes", icon: ListChecks },
    ],
  },
  {
    title: "Equipe",
    // Tela do dia a dia do gestor: incluir, editar e desligar trabalhadores (sem mexer em setores e cargos).
    items: [{ label: "Trabalhadores", href: "/app/equipe", phase: "MVP", icon: Users }],
  },
  {
    title: "Cadastros",
    oculto: true, // os cadastros ficam numa tela à parte: Administração › Cadastros
    items: [
      { label: "Empresa e unidades", href: "/app/empresa", phase: "MVP", icon: Building2 },
      { label: "Setores", href: "/app/setores", phase: "MVP", icon: Network },
      { label: "Cargos e funções", href: "/app/cargos", phase: "MVP", icon: BriefcaseBusiness },
      { label: "Trabalhadores", href: "/app/trabalhadores", phase: "MVP", icon: Users },
      { label: "Permissões", href: "/app/permissoes", phase: "MVP", icon: KeyRound },
    ],
  },
  {
    title: "Riscos",
    items: [
      { label: "GRO/PGR", href: "/app/pgr", phase: "MVP", module: "pgr", icon: ShieldAlert },
    ],
  },
  {
    title: "Operação",
    items: [
      { label: "EPI", href: "/app/epi", phase: "MVP", module: "epi", icon: HardHat },
      { label: "Checklists digitais", href: "/app/inspecoes", phase: "MVP", module: "inspecoes", icon: ClipboardCheck },
      { label: "APR digital", href: "/app/apr", phase: "MVP", module: "apr_pt", icon: FileWarning },
      { label: "Permissão de trabalho", href: "/app/pt", phase: "MVP", module: "apr_pt", icon: FileKey },
      { label: "Eventos e desvios", href: "/app/eventos", phase: "MVP", module: "eventos", icon: Siren },
    ],
  },
  {
    title: "Gestão",
    items: [
      { label: "Painel de indicadores", href: "/painel", phase: "MVP", module: "dashboard", icon: ChartColumn },
      { label: "Horas trabalhadas (HHT)", href: "/app/hht", phase: "MVP", module: "dashboard", icon: Clock },
      { label: "Plano e módulos", href: "/app/plano", phase: "MVP", icon: CreditCard },
    ],
  },
  {
    title: "Administração",
    admin: true,
    items: [
      { label: "Cadastros", href: "/app/cadastros", phase: "MVP", icon: Settings2 },
      { label: "Histórico", href: "/app/historico", phase: "MVP", icon: History },
    ],
  },
];

/** Perfis administradores da empresa: veem a tela de Cadastros. */
export function ehAdministrador(role: string) {
  return role === "proprietario" || role === "admin_ehs";
}

/** Grupos que a pessoa vê no menu lateral. */
export function gruposDoMenu(admin: boolean) {
  return NAV.filter((g) => !g.oculto && (!g.admin || admin));
}

/** Grupos que a busca (Ctrl K) oferece: o administrador acha tudo, inclusive os cadastros. */
export function gruposDaBusca(admin: boolean) {
  return NAV.filter((g) => admin || (!g.oculto && !g.admin));
}

/** Atalhos do botão "+ Novo" e da busca ⌘K: levam ao formulário de criação de cada tela. */
export const NOVOS: { label: string; href: string; module?: string; icon: LucideIcon }[] = [
  { label: "Registrar evento ou desvio", href: "/app/eventos#novo", module: "eventos", icon: Siren },
  { label: "Novo plano de ação", href: "/app/acoes#novo", module: "acoes", icon: ListChecks },
  { label: "Novo checklist", href: "/app/inspecoes#novo", module: "inspecoes", icon: ClipboardCheck },
  { label: "Nova APR", href: "/app/apr#novo", module: "apr_pt", icon: FileWarning },
  { label: "Nova permissão de trabalho", href: "/app/pt#novo", module: "apr_pt", icon: FileKey },
  { label: "Novo trabalhador", href: "/app/equipe?novo=1#novo", icon: Users },
];

/** Nomes das subpáginas, para o caminho (breadcrumb) no topo. */
export const SUBPAGINAS: Record<string, string> = {
  modelos: "Modelos",
  plano: "Plano",
  todas: "Todas as ações",
  mapa: "Mapa",
  privacidade: "Privacidade",
};


const livre = (modulos: string[], m?: string) => !m || modulos.includes("*") || modulos.includes(m);
export const itemLiberado = livre;

/** Item do menu correspondente à rota (o mais específico vence). */
export function itemAtual(pathname: string) {
  let melhor: { grupo: string; item: NavItem } | null = null;
  for (const g of NAV)
    for (const i of g.items) {
      if (!i.href) continue;
      if (pathname === i.href || pathname.startsWith(`${i.href}/`)) {
        if (!melhor || i.href.length > melhor.item.href!.length) melhor = { grupo: g.title, item: i };
      }
    }
  return melhor;
}
