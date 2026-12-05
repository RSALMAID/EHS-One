import { AprImpressao } from "@/components/apr/AprImpressao";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> };

export default async function Page({ params, searchParams }: Props) {
  const { id } = await params;
  const { erro } = await searchParams;
  return <AprImpressao id={id} base="/app" erro={erro} />;
}
