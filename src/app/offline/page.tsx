export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6 text-center">
      <p className="text-4xl">📶</p>
      <h1 className="mt-3 text-xl font-bold">Sem internet</h1>
      <p className="mt-2 text-sm text-slate-600">
        Esta tela ainda não foi aberta neste celular com internet, então não há uma cópia guardada. As telas do Meu EHS que
        você já abriu continuam disponíveis, e os relatos feitos sem internet são enviados quando a conexão voltar.
      </p>
      <a href="/meu" className="btn mt-6">Voltar ao Meu EHS</a>
    </main>
  );
}
