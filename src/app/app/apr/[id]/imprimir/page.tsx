import { AprImpressao } from "@/components/apr/AprImpressao";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <AprImpressao id={id} base="/app" />;
}
