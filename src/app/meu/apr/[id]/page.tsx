import { AprDetalhe } from "@/components/apr/AprDetalhe";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; comparar?: string }> };

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { erro, comparar }] = await Promise.all([params, searchParams]);
  return <AprDetalhe id={id} base="/meu" erro={erro} comparar={comparar} />;
}
