import { AprMontar } from "@/components/apr/AprMontar";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ passo?: string; perigo?: string; erro?: string }>;
};

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { passo, perigo, erro }] = await Promise.all([params, searchParams]);
  return <AprMontar id={id} base="/app" passo={passo} perigo={perigo} erro={erro} />;
}
