"use server";

import { redirect } from "next/navigation";
import { campo } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";

/** Pedido de contratação vindo do site: vai para a tela /admin da equipe EHS One. */
export async function pedirContratacao(formData: FormData) {
  const plano = campo(formData, "plano") ?? "";
  // Campo escondido que pessoas não veem: se vier preenchido, é robô.
  if (campo(formData, "site")) redirect("/contratar/obrigado");
  const funcionarios = Number(campo(formData, "funcionarios"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_lead", {
    p_plan: plano,
    p_company: campo(formData, "empresa") ?? "",
    p_contact: campo(formData, "nome") ?? "",
    p_email: campo(formData, "email") ?? "",
    p_phone: campo(formData, "telefone"),
    p_cnpj: campo(formData, "cnpj"),
    p_employees: Number.isInteger(funcionarios) && funcionarios > 0 ? funcionarios : null,
    p_message: campo(formData, "mensagem"),
  });
  if (error) {
    const msg = error.message.includes("submit_lead") ? "Não foi possível enviar agora. Tente de novo mais tarde." : error.message;
    redirect(`/contratar?plano=${encodeURIComponent(plano)}&erro=${encodeURIComponent(msg)}`);
  }
  redirect("/contratar/obrigado");
}
