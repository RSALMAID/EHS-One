import {
  Armchair,
  Award,
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  Clock,
  Construction,
  Hand,
  CreditCard,
  FileKey,
  FileWarning,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  Handshake,
  HardHat,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  Leaf,
  ListChecks,
  type LucideIcon,
  Megaphone,
  MessagesSquare,
  Network,
  Scale,
  Settings2,
  ShieldAlert,
  Siren,
  Sparkles,
  Stethoscope,
  Users,
  UsersRound,
} from "lucide-react";

export type NavItem = { label: string; href?: string; phase: "MVP" | "V2" | "Premium"; module?: string; icon: LucideIcon };
/** `oculto`: não aparece no menu nem nos cartões do Início (continua valendo para o caminho no topo e para a busca do administrador).
 *  `admin`: só aparece para quem tem perfil administrador. */
export type NavGroup = { title: string; items: NavItem[]; oculto?: boolean; admin?: boolean };

// Espelha o mapa de telas: itens com href já existem; os demais aparecem
// como "em breve" para mostrar a estrutura completa do produto.
export const NAV: NavGroup[] = [
  {
    title: "Início",
    items: [
      { label: "Início", href: "/app", phase: "MVP", icon: LayoutDashboard },
      { label: "Agenda EHS", phase: "MVP", icon: CalendarDays },
      { label: "Plano de ação", href: "/app/acoes", phase: "MVP", module: "acoes", icon: ListChecks },
      { label: "Copiloto", phase: "MVP", icon: Sparkles },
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
      { label: "Terceiros", href: "/app/contratadas", phase: "MVP", module: "terceiros", icon: Handshake },
      { label: "Permissões", href: "/app/permissoes", phase: "MVP", icon: KeyRound },
    ],
  },
  {
    title: "Riscos",
    items: [
      { label: "GRO/PGR", href: "/app/pgr", phase: "MVP", module: "pgr", icon: ShieldAlert },
      { label: "Higiene ocupacional", href: "/app/higiene", phase: "MVP", module: "higiene", icon: FlaskConical },
      { label: "Meio ambiente", href: "/app/ambiente", phase: "MVP", module: "meio_ambiente", icon: Leaf },
      { label: "Ergonomia", href: "/app/ergonomia", phase: "MVP", module: "ergonomia", icon: Armchair },
      { label: "Requisitos legais", href: "/app/requisitos", phase: "MVP", module: "requisitos_legais", icon: Scale },
    ],
  },
  {
    title: "Operação",
    items: [
      { label: "EPI", href: "/app/epi", phase: "MVP", module: "epi", icon: HardHat },
      { label: "Treinamentos", href: "/app/treinamentos", phase: "MVP", module: "treinamentos", icon: GraduationCap },
      { label: "Autorizações", href: "/app/autorizacoes", phase: "MVP", module: "autorizacoes", icon: BadgeCheck },
      { label: "Saúde ocupacional", href: "/app/saude", phase: "MVP", module: "saude", icon: HeartPulse },
      { label: "Frentes de serviço", href: "/app/frentes", phase: "MVP", module: "frentes", icon: Construction },
      { label: "Inspeções e checklists", href: "/app/inspecoes", phase: "MVP", module: "inspecoes", icon: ClipboardCheck },
      { label: "APR digital", href: "/app/apr", phase: "MVP", module: "apr_pt", icon: FileWarning },
      { label: "Permissão de trabalho", href: "/app/pt", phase: "MVP", module: "apr_pt", icon: FileKey },
      { label: "Eventos e desvios", href: "/app/eventos", phase: "MVP", module: "eventos", icon: Siren },
      { label: "Recusas de atividade", href: "/app/recusas", phase: "MVP", module: "eventos", icon: Hand },
    ],
  },
  {
    title: "Gestão",
    items: [
      { label: "DDS", href: "/app/dds", phase: "MVP", module: "dds", icon: MessagesSquare },
      { label: "Comunicados", href: "/app/comunicados", phase: "MVP", module: "dds", icon: Megaphone },
      { label: "Documentos", href: "/app/documentos", phase: "MVP", module: "documentos", icon: FolderOpen },
      { label: "CIPA", href: "/app/cipa", phase: "MVP", module: "cipa_sesmt", icon: UsersRound },
      { label: "SESMT", href: "/app/sesmt", phase: "MVP", module: "cipa_sesmt", icon: Stethoscope },
      { label: "Painel de indicadores", href: "/painel", phase: "MVP", module: "dashboard", icon: ChartColumn },
      { label: "HHT", href: "/app/hht", phase: "MVP", module: "hht", icon: Clock },
      { label: "ISO 45001 e 14001", href: "/app/iso", phase: "MVP", module: "iso", icon: Award },
      { label: "Plano e módulos", href: "/app/plano", phase: "MVP", icon: CreditCard },
    ],
  },
  {
    title: "Administração",
    admin: true,
    items: [{ label: "Cadastros", href: "/app/cadastros", phase: "MVP", icon: Settings2 }],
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
  { label: "Nova inspeção", href: "/app/inspecoes#novo", module: "inspecoes", icon: ClipboardCheck },
  { label: "Nova AEP (ergonomia)", href: "/app/ergonomia#novo", module: "ergonomia", icon: Armchair },
  { label: "Nova APR", href: "/app/apr#novo", module: "apr_pt", icon: FileWarning },
  { label: "Nova permissão de trabalho", href: "/app/pt#novo", module: "apr_pt", icon: FileKey },
  { label: "Novo DDS", href: "/app/dds#novo", module: "dds", icon: MessagesSquare },
  { label: "Novo documento", href: "/app/documentos#novo", module: "documentos", icon: FolderOpen },
  { label: "Novo trabalhador", href: "/app/equipe?novo=1#novo", icon: Users },
];

/** Nomes das subpáginas, para o caminho (breadcrumb) no topo. */
export const SUBPAGINAS: Record<string, string> = {
  modelos: "Modelos",
  plano: "Plano",
  todas: "Todas as ações",
  objetivos: "Objetivos",
  auditorias: "Auditorias",
  analise: "Análise crítica",
  mapa: "Mapa",
  turma: "Turma",
  reuniao: "Reunião",
  licencas: "Licenças",
  acessos: "Acessos (LGPD)",
  privacidade: "Privacidade",
  laudos: "Laudos",
  ppp: "PPP",
  carteirinhas: "Carteirinhas",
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
