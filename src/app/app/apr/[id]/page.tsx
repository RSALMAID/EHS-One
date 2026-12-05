import { AprDetalhe } from "@/components/apr/AprDetalhe";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; comparar?: string; pgr?: string }> };

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { erro, comparar, pgr }] = await Promise.all([params, searchParams]);
  return <AprDetalhe id={id} base="/app" erro={erro} comparar={comparar} pgr={pgr} />;
}
