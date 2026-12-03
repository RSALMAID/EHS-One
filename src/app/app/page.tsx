import { CartoesModulos } from "@/components/CartoesModulos";
import { modulosLiberados } from "@/lib/modulos";
import { requireOrg } from "@/lib/org";

export default async function InicioPage() {
  const org = await requireOrg();
  return <CartoesModulos modulos={await modulosLiberados(org.id)} empresa={org.name} />;
}
