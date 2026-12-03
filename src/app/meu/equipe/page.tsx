import { ListaEquipe } from "@/components/meu/ListaEquipe";
import { minhaEquipe } from "@/lib/equipe";

export default async function MinhaEquipe() {
  return <ListaEquipe equipe={await minhaEquipe()} />;
}
