"use client";

import { sair } from "@/app/entrar/actions";
import { limparPaginasGuardadas } from "@/lib/filaOffline";

/** Sair também apaga as páginas guardadas no celular, para o próximo usuário não ver. */
export function BotaoSair() {
  return (
    <form
      action={async () => {
        await limparPaginasGuardadas().catch(() => {});
        await sair();
      }}
    >
      <button className="text-slate-600">Sair</button>
    </form>
  );
}
