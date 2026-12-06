import { requireModule } from "@/lib/modulos";

/** Horas trabalhadas fazem parte do módulo Indicadores (base da TF e da TG). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule("dashboard");
  return children;
}
