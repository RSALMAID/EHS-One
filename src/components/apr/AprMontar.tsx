import Link from "next/link";
import { notFound } from "next/navigation";
import { finalizarApr, salvarPassoApr, salvarPerigoApr } from "@/app/app/apr/actions";
import { BotaoEnviar } from "@/components/BotaoEnviar";
import { Erro } from "@/components/Erro";
import {
  CLIMA, EPIS_ESPECIFICOS, LIMITACOES, PASSOS, PERIGOS, pendencias, rotuloDe, type Blocos,
  FOTOS_BLOQUEIO_MAX,
} from "@/lib/aprBlocos";
import { APR_EM_RASCUNHO, numeroApr, podeAprovar, STATUS_APR } from "@/lib/apr";
import { situacaoCA } from "@/lib/epi";
import { urlLogo } from "@/lib/logo";
import { requireOrg } from "@/lib/org";
import { registrarAcesso } from "@/lib/acessos";
import { createClient } from "@/lib/supabase/server";
import { Participantes, type Assinante } from "./Participantes";
import { Pictograma } from "./Pictograma";

const paraInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : "";

const chip = "flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50";

function SimNao({ nome, valor, obrigatorio = true }: { nome: string; valor: boolean | null | undefined; obrigatorio?: boolean }) {
  const v = valor === true ? "sim" : valor === false ? "nao" : "";
  return (
    <div className="flex gap-2">
      {[["sim", "Sim"], ["nao", "Não"]].map(([k, r]) => (
        <label key={k} className={`${chip} min-w-20 justify-center font-medium`}>
          <input type="radio" name={nome} value={k} defaultChecked={v === k} required={obrigatorio} className="sr-only" />
          {r}
        </label>
      ))}
    </div>
  );
}

export async function AprMontar({ id, base, passo, perigo, erro }: { id: string; base: "/app" | "/meu"; passo?: string; perigo?: string; erro?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: apr }, { data: setores }, { data: assinaturas }, { data: pessoas }, logo, podeFin] = await Promise.all([
    supabase
      .from("aprs")
      .select("id, number, title, status, revision, planned_on, location, description, sector_id, equipment_tag, window_start, window_end, simultaneous_activities, interfaces, blocos")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("sectors").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("task_signatures").select("id, worker_id, role, signed_at").eq("apr_id", id).order("created_at"),
    supabase.rpc("worker_directory", { p_org: org.id }),
    urlLogo(supabase, org.id),
    supabase.rpc("can_finalize_apr", { p_id: id }),
  ]);
  // EPIs do cadastro da empresa; os ligados aos riscos do PGR trazidos para a APR vêm marcados.
  const [{ data: episEmpresa }, { data: etapasPgr }] = await Promise.all([
    supabase.from("ppe_items").select("id, name, ca_number, ca_valid_until").eq("organization_id", org.id).eq("active", true).order("name"),
    supabase.from("apr_steps").select("risk_id").eq("apr_id", id).not("risk_id", "is", null),
  ]);
  const riscosPgr = ((etapasPgr ?? []) as { risk_id: string }[]).map((e) => e.risk_id);
  const { data: episRisco } = riscosPgr.length
    ? await supabase.from("ppe_risks").select("ppe_item_id").in("risk_id", riscosPgr)
    : { data: [] as { ppe_item_id: string }[] };
  const sugeridos = new Set(((episRisco ?? []) as { ppe_item_id: string }[]).map((r) => r.ppe_item_id));
  if (!apr) notFound();
  // Sem o SQL 0047 a função não existe: o botão fica como antes e o banco decide.
  const podeFinalizar = podeFin.error ? true : podeFin.data === true;
  const n = Math.min(Math.max(Number(passo) || 1, 1), 7);
  const b = (apr.blocos ?? {}) as Blocos;
  const falta = pendencias(apr, b);
  const fotosBrutas = b.energias?.fotos ?? [];
  const assinadas = fotosBrutas.length ? (await supabase.storage.from("evidencias").createSignedUrls(fotosBrutas.map((f) => f.caminho), 3600)).data : null;
  if (fotosBrutas.length) await registrarAcesso(org.id, "foto", { o: "APR (bloqueio)", id: apr.id, qtd: fotosBrutas.length });
  const fotosBloqueio = fotosBrutas.map((f) => ({ ...f, url: assinadas?.find((a) => a.path === f.caminho)?.signedUrl ?? null }));
  const pendenciasGerais = ([1, 2, 3, 4, 5, 6] as const).flatMap((k) =>
    falta[k].filter((m) => !m.startsWith("Aviso:") || k === 2 || k === 6).map((m) => `${PASSOS[k - 1].nome}: ${m.replace("Aviso: ", "")}`),
  );
  const sigs = (assinaturas ?? []) as Assinante[];
  const emissores = sigs.filter((x) => x.role === "emitente" && x.signed_at).map((x) => x.worker_id);
  const temEmissorEResponsavel =
    emissores.length > 0 && sigs.some((x) => x.role === "responsavel" && x.signed_at && !emissores.includes(x.worker_id));
  const voltar = `${base}/apr/${id}`;
  const travada = !APR_EM_RASCUNHO.includes(apr.status);
  // Em revisão o conteúdo fica travado, mas ainda se assina e finaliza.
  const finalizavel = !travada || apr.status === "aguardando_aprovacao";
  const geralTravado = apr.revision > 0;
  const hidden = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="base" value={base} />
      <input type="hidden" name="passo" value={n} />
    </>
  );
  const rodape = (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
      {n > 1 ? <Link href={`${voltar}/montar?passo=${n - 1}`} className="btn-ghost">← Voltar</Link> : <span />}
      <BotaoEnviar className="btn min-w-40">Salvar e seguir →</BotaoEnviar>
    </div>
  );
  const card = "mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-6";
  const respondidos = PERIGOS.filter((p) => b.perigos?.[p.id]).length;
  const atual = PERIGOS.find((p) => p.id === perigo) ?? PERIGOS.find((p) => !b.perigos?.[p.id]) ?? PERIGOS[0];
  const posAtual = PERIGOS.findIndex((p) => p.id === atual.id);
  const respAtual = b.perigos?.[atual.id];

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-3">
        <Link href={voltar} className="text-sm text-emerald-700 underline">← {numeroApr(apr.number)}</Link>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="Logo da empresa" className="max-h-10 max-w-32 object-contain" />
        )}
      </div>
      <h1 className="mt-3 text-xl font-bold">Montar a {numeroApr(apr.number)}</h1>
      <p className="text-sm text-slate-600">{apr.title}</p>

      <nav aria-label="Abas da APR" className="mt-4 flex gap-1 overflow-x-auto pb-1">
        {PASSOS.map((p) => {
          const completa = falta[p.n].length === 0 && p.n < 7;
          return (
            <Link
              key={p.n}
              href={`${voltar}/montar?passo=${p.n}`}
              aria-current={p.n === n ? "step" : undefined}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                p.n === n ? "bg-emerald-700 text-white" : completa ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
              }`}
            >
              <span className="font-bold">{completa && p.n !== n ? "✓" : p.n}</span> {p.nome}
            </Link>
          );
        })}
      </nav>
      <Erro mensagem={erro} />
      {travada && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Esta APR está “{STATUS_APR[apr.status] ?? apr.status}”. Para mudar, volte para rascunho (se estiver em revisão) ou abra uma nova
          versão na página da APR.
        </p>
      )}

      {n === 1 && (
        <form action={salvarPassoApr} className="mt-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4 lg:p-6">
          {hidden}
          <h2 className="font-semibold col-span-full">Geral</h2>
          {geralTravado && (
            <>
              <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700 col-span-full">
                Nova versão: a aba Geral não muda, porque é a mesma atividade. Vigência, atividades simultâneas e interfaces podem mudar.
              </p>
              <input type="hidden" name="setor" value={apr.sector_id ?? ""} />
            </>
          )}
          <label className="text-sm sm:col-span-2">Tarefa<input name="titulo" required readOnly={geralTravado} defaultValue={apr.title} className="input mt-1" /></label>
          <label className="text-sm">Data de elaboração<input name="data" type="date" defaultValue={apr.planned_on} className="input mt-1" /></label>
          <label className="text-sm">
            Área ou setor
            <select name="setor" defaultValue={apr.sector_id ?? ""} className="input mt-1" disabled={geralTravado}>
              <option value="">— escolha —</option>
              {(setores ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm col-span-full">Operação a realizar<textarea name="descricao" rows={2} required readOnly={geralTravado} defaultValue={apr.description ?? ""} className="input mt-1" placeholder="Descreva a atividade de forma clara e objetiva" /></label>
          <label className="text-sm">Localização técnica<input name="local" required readOnly={geralTravado} defaultValue={apr.location ?? ""} className="input mt-1" placeholder="Onde, na planta" /></label>
          <label className="text-sm">Posto de emergência<input name="posto_emergencia" required readOnly={geralTravado} defaultValue={b.geral?.posto_emergencia ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Equipamento ou ativo (TAG)<input name="ativo" readOnly={geralTravado} defaultValue={apr.equipment_tag ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Início da vigência<input name="janela_inicio" type="datetime-local" defaultValue={paraInput(apr.window_start)} className="input mt-1" /></label>
          <label className="text-sm">Atividades simultâneas<input name="simultaneas" defaultValue={apr.simultaneous_activities ?? ""} className="input mt-1" /></label>
          <label className="text-sm lg:col-span-2">Interfaces<input name="interfaces" defaultValue={apr.interfaces ?? ""} className="input mt-1" /></label>
          <div className="col-span-full">{rodape}</div>
        </form>
      )}

      {n === 2 && (
        <form action={salvarPassoApr} className={card}>
          {hidden}
          <h2 className="font-semibold">Condições pessoais</h2>
          <p className="text-sm text-slate-600">Verifique se a equipe está em condições de executar a tarefa. Com qualquer resposta Não, a APR não chega à assinatura.</p>
          <div className="grid gap-x-10 gap-y-3 lg:grid-cols-2">
          {LIMITACOES.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
              <span className="min-w-0 flex-1">{l.pergunta}</span>
              <SimNao nome={l.id} valor={b.limitacoes?.[l.id] as boolean | null | undefined} />
            </div>
          ))}
          </div>
          <label className="block text-sm">Observações<textarea name="obs" rows={2} defaultValue={(b.limitacoes?.obs as string) ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 3 && (
        <form action={salvarPassoApr} className={`${card} group`}>
          {hidden}
          <h2 className="font-semibold">Meteorologia</h2>
          <p className="text-sm text-slate-600">Escolha a condição do tempo no local. Se não corresponder a nenhuma, use &ldquo;Outra condição&rdquo;.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {CLIMA.map((c) => (
              <label key={c.id} className={chip}>
                <input type="radio" name="condicao" value={c.id} required defaultChecked={b.ambiente?.condicao === c.id} className="accent-emerald-700" />
                {c.rotulo}
              </label>
            ))}
          </div>
          <label className="block text-sm">Se for outra condição, descreva<input name="condicao_outra" defaultValue={b.ambiente?.condicao_outra ?? ""} className="input mt-1" /></label>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
            <span>Existe risco por causa do tempo?</span>
            <SimNao nome="existe_risco" valor={b.ambiente?.existe_risco} />
          </div>
          <label className="block text-sm">Se sim, descreva as medidas adotadas<textarea name="medidas" rows={2} defaultValue={b.ambiente?.medidas ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 4 && (
        <div className="mt-5 space-y-3">
          <h2 className="font-semibold">Perigos, um por vez</h2>
          <nav aria-label="Perigos" className="flex gap-2 overflow-x-auto pb-1">
            {PERIGOS.map((p) => {
              const r = b.perigos?.[p.id];
              return (
                <Link
                  key={p.id}
                  href={`${voltar}/montar?passo=4&perigo=${p.id}`}
                  aria-label={p.nome}
                  aria-current={p.id === atual.id ? "step" : undefined}
                  className={`flex shrink-0 flex-col items-center gap-1 rounded-xl p-1.5 ${p.id === atual.id ? "bg-slate-100" : ""}`}
                >
                  <Pictograma id={p.icone} tamanho="size-10" />
                  <span className={`h-1 w-10 rounded-full ${!r ? "bg-slate-200" : r.presente ? "bg-amber-500" : "bg-emerald-600"}`} />
                </Link>
              );
            })}
          </nav>
          <p className="text-xs text-slate-600">Perigo {posAtual + 1} de {PERIGOS.length}: {respondidos} respondido(s), faltam {PERIGOS.length - respondidos}.</p>
          <form action={salvarPerigoApr} className="group space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={atual.id}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="base" value={base} />
            <input type="hidden" name="perigo" value={atual.id} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Pictograma id={atual.icone} />
                <p className="font-semibold">{atual.nome}</p>
              </div>
              <SimNao nome="presente" valor={respAtual?.presente} />
            </div>
            <p className="text-xs text-slate-500">As opções são sugestões gerais: valide para a sua operação.</p>
            <div className="hidden space-y-4 group-has-[input[value=sim]:checked]:block">
              {atual.livre ? (
                <div className="grid gap-3 lg:grid-cols-3">
                  <label className="text-sm">Qual é o perigo?<input name="descricao" defaultValue={respAtual?.descricao ?? ""} className="input mt-1" /></label>
                  <label className="text-sm">Qual é o risco?<input name="risco_texto" defaultValue={respAtual?.risco_texto ?? ""} className="input mt-1" /></label>
                  <label className="text-sm">Qual é a medida de controle?<input name="controle_texto" defaultValue={respAtual?.controle_texto ?? ""} className="input mt-1" /></label>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <fieldset>
                    <legend className="text-xs font-semibold uppercase text-slate-500">Riscos</legend>
                    <div className="mt-1 grid gap-1.5 xl:grid-cols-2">
                      {atual.riscos.map((r) => (
                        <label key={r.id} className={chip}>
                          <input type="checkbox" name="riscos" value={r.id} defaultChecked={respAtual?.riscos.includes(r.id)} className="accent-emerald-700" />
                          {r.rotulo}
                        </label>
                      ))}
                    </div>
                    <label className="mt-2 block text-sm">Outro risco<input name="outro_risco" defaultValue={respAtual?.outro_risco ?? ""} className="input mt-1" /></label>
                  </fieldset>
                  <fieldset>
                    <legend className="text-xs font-semibold uppercase text-slate-500">Controles</legend>
                    <div className="mt-1 grid gap-1.5 xl:grid-cols-2">
                      {atual.controles.map((r) => (
                        <label key={r.id} className={chip}>
                          <input type="checkbox" name="controles" value={r.id} defaultChecked={respAtual?.controles.includes(r.id)} className="accent-emerald-700" />
                          {r.rotulo}
                        </label>
                      ))}
                    </div>
                    <label className="mt-2 block text-sm">Outra medida de controle<input name="outro_controle" defaultValue={respAtual?.outro_controle ?? ""} className="input mt-1" /></label>
                  </fieldset>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {posAtual > 0 ? (
                <Link href={`${voltar}/montar?passo=4&perigo=${PERIGOS[posAtual - 1].id}`} className="btn-ghost">← Perigo anterior</Link>
              ) : (
                <Link href={`${voltar}/montar?passo=3`} className="btn-ghost">← Meteorologia</Link>
              )}
              <BotaoEnviar className="btn min-w-40">{posAtual === PERIGOS.length - 1 ? "Salvar e ir para EPI →" : "Salvar e ir ao próximo →"}</BotaoEnviar>
            </div>
          </form>
        </div>
      )}

      {n === 5 && (
        <form action={salvarPassoApr} className={card}>
          {hidden}
          <h2 className="font-semibold">EPI: proteção específica</h2>
          <p className="text-sm text-slate-600">Marque o que a tarefa exige, além dos EPIs básicos da área. A aba não pode ficar sem resposta.</p>
          {!!episEmpresa?.length && (
            <fieldset>
              <legend className="text-xs font-semibold uppercase text-slate-500">EPIs do cadastro da empresa</legend>
              {sugeridos.size > 0 && !b.epis?.cadastro && (
                <p className="mt-1 text-xs text-slate-600">Já vêm marcados os EPIs ligados aos riscos do PGR desta APR. Confira antes de salvar.</p>
              )}
              <div className="mt-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {episEmpresa.map((e) => {
                  const ca = situacaoCA(e.ca_valid_until);
                  const marcado = b.epis?.cadastro ? b.epis.cadastro.some((c) => c.id === e.id) : sugeridos.has(e.id);
                  return (
                    <label key={e.id} className={chip}>
                      <input type="checkbox" name="epi_cadastro" value={e.id} defaultChecked={marcado} className="accent-emerald-700" />
                      <span className="min-w-0">
                        <span className="block">{e.name}{sugeridos.has(e.id) && <span className="ml-1 text-xs text-emerald-700">(PGR)</span>}</span>
                        <span className={`block text-xs ${ca.classe}`}>{e.ca_number ? `CA ${e.ca_number} · ` : "Sem CA · "}{ca.texto}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <p className="text-xs font-semibold uppercase text-slate-500">Proteção específica</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {EPIS_ESPECIFICOS.map((e) => (
              <label key={e.id} className={chip}>
                <Pictograma id={e.id === "auricular" ? "auricular" : "epi"} tamanho="size-8" />
                <input type="checkbox" name="epis" value={e.id} defaultChecked={b.epis?.selecionados?.includes(e.id)} className="accent-emerald-700" />
                {e.rotulo}
              </label>
            ))}
          </div>
          <label className="block text-sm">Outro elemento de proteção especial<input name="outros" defaultValue={b.epis?.outros ?? ""} className="input mt-1" /></label>
          <label className={chip}>
            <input type="checkbox" name="nenhum" defaultChecked={b.epis?.nenhum} className="accent-emerald-700" />
            Não requer EPI específico
          </label>
          {rodape}
        </form>
      )}

      {n === 6 && (
        <form action={salvarPassoApr} className={`${card} group`}>
          {hidden}
          <h2 className="font-semibold">Bloqueios</h2>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>É preciso bloquear alguma energia?</span>
            <SimNao nome="precisa" valor={b.energias?.precisa} />
          </div>
          <div className="hidden gap-x-10 gap-y-4 group-has-[input[name=precisa][value=sim]:checked]:grid lg:grid-cols-2">
            <label className="block text-sm">Qual energia ou equipamento será bloqueado?<input name="fonte" defaultValue={b.energias?.fonte ?? ""} className="input mt-1" /></label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>O bloqueio foi executado?</span>
              <SimNao nome="executado" valor={b.energias?.executado} obrigatorio={false} />
            </div>
            <label className="block text-sm">Número do cadeado ou da etiqueta<input name="cadeado_etiqueta" defaultValue={b.energias?.cadeado_etiqueta ?? ""} className="input mt-1" /></label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>Existem energias remanescentes?</span>
              <SimNao nome="residual" valor={b.energias?.residual} obrigatorio={false} />
            </div>
            <label className="block text-sm">Se sim: qual é e como foi controlada<textarea name="residual_descricao" rows={2} defaultValue={b.energias?.residual_descricao ?? ""} className="input mt-1" /></label>
            <div className="rounded-md bg-slate-50 p-3 text-sm lg:col-span-2">
              <p className="font-medium">Foto de evidência do bloqueio</p>
              <p className="text-xs text-slate-600">Fotografe o cadeado e a etiqueta no ponto bloqueado. Até {FOTOS_BLOQUEIO_MAX} fotos.</p>
              {fotosBloqueio.length > 0 && (
                <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {fotosBloqueio.map((f) => (
                    <li key={f.caminho} className="rounded-md border border-slate-200 bg-white p-1 text-xs">
                      {f.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.url} alt={f.nome} className="h-24 w-full rounded object-cover" />
                      ) : (
                        <span className="block h-24">{f.nome}</span>
                      )}
                      <label className="mt-1 flex items-center gap-1">
                        <input type="checkbox" name="remover_foto" value={f.caminho} /> Tirar
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <input type="file" name="fotos" accept="image/*" capture="environment" multiple className="mt-2 block w-full text-xs" />
            </div>
          </div>
          {rodape}
        </form>
      )}

      {n === 7 && (
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-3">
          <ResumoBlocos blocos={b} />
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <h2 className="font-semibold">Responsáveis e finalização</h2>
            <p className="mt-1 text-slate-600">
              A APR vale com a assinatura de duas pessoas diferentes: o <strong>Emissor</strong> e o <strong>Responsável pela atividade</strong>.
              Não há aprovação de gestor.
            </p>
            {geralTravado && !travada && (
              <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-sky-900">
                Nova versão (R{apr.revision + 1}): as assinaturas começam do zero. Todos assinam de novo; as assinaturas da R{apr.revision} ficam
                guardadas no histórico da APR.
              </p>
            )}
            {pendenciasGerais.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-amber-900">
                {pendenciasGerais.map((m) => <li key={m}>{m}</li>)}
              </ul>
            ) : (
              <p className="mt-2 text-emerald-800">Todas as abas estão completas.</p>
            )}
          </div>
          </div>
          <div className="space-y-3">
          <Participantes
            alvo={{ apr: apr.id }}
            assinaturas={(assinaturas ?? []) as Assinante[]}
            pessoas={(pessoas ?? []) as { id: string; full_name: string }[]}
            meuWorkerId={org.workerId}
            podeEditar={!travada}
            podeAssinar={!["encerrada", "cancelada", "expirada"].includes(apr.status)}
            voltar={`${voltar}/montar?passo=7`}
            equipe={podeAprovar(org.role) && base === "/app"}
            papeis={["emitente", "responsavel", "executante"]}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <Link href={`${voltar}/montar?passo=6`} className="btn-ghost">← Voltar</Link>
            {!finalizavel ? (
              <Link href={voltar} className="btn">Ver a APR →</Link>
            ) : (
              <form action={finalizarApr}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="base" value={base} />
                <button className="btn min-w-40" disabled={pendenciasGerais.length > 0 || !temEmissorEResponsavel || !podeFinalizar}>Finalizar APR</button>
              </form>
            )}
          </div>
          {finalizavel && !temEmissorEResponsavel && pendenciasGerais.length === 0 && (
            <p className="text-xs text-slate-600">O botão libera quando o Emissor e o Responsável pela atividade tiverem assinado.</p>
          )}
          {finalizavel && temEmissorEResponsavel && !podeFinalizar && (
            <p className="text-xs text-slate-600">
              Quem finaliza: o Emissor ou o Responsável que assinaram, ou quem tem a permissão “Aprovar e finalizar APR”
              (o administrador concede em Administração › Permissões).
            </p>
          )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Resumo somente leitura dos blocos (usado na última aba e na página da APR). */
export function ResumoBlocos({ blocos: b }: { blocos: Blocos }) {
  const perigos = PERIGOS.map((p) => [p, b.perigos?.[p.id]] as const).filter(([, v]) => v?.presente);
  const naoLimite = LIMITACOES.filter((l) => b.limitacoes?.[l.id] === false);
  const vazio = !b.geral && !b.entrega && !b.limitacoes && !b.ambiente && !b.perigos && !b.epis && !b.energias;
  if (vazio) return <p className="text-sm text-slate-500">Os blocos desta APR ainda não foram preenchidos.</p>;
  const a = b.ambiente;
  return (
    <div className="space-y-3 text-sm">
      {naoLimite.length > 0 && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-red-900">
          Condições pessoais com resposta Não: {naoLimite.map((l) => l.pergunta).join(" · ")}. A APR não pode ser assinada.
        </p>
      )}
      {b.entrega && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
          Tarefa entregue: local seguro e área limpa, recebida por {b.entrega.recebido_por}.
        </p>
      )}
      {b.geral?.posto_emergencia && <p><span className="text-slate-500">Posto de emergência:</span> {b.geral.posto_emergencia}</p>}
      {a?.condicao && (
        <p>
          <span className="text-slate-500">Tempo:</span> {a.condicao === "outro" ? a.condicao_outra : rotuloDe(CLIMA, a.condicao)}
          {a.existe_risco != null && ` · ${a.existe_risco ? "com risco" : "sem risco"}`}{a.medidas ? ` · ${a.medidas}` : ""}
        </p>
      )}
      {perigos.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {perigos.map(([p, v]) => (
            <li key={p.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <Pictograma id={p.icone} tamanho="size-9" />
              <div>
                <p className="font-medium">{p.livre ? v?.descricao || p.nome : p.nome}</p>
                {p.livre ? (
                  <p className="text-xs text-slate-600">Risco: {v?.risco_texto} · Controle: {v?.controle_texto}</p>
                ) : (
                  <>
                    <p className="text-xs text-slate-600">Riscos: {[...(v?.riscos ?? []).map((r) => rotuloDe(p.riscos, r)), v?.outro_risco].filter(Boolean).join(", ")}</p>
                    <p className="text-xs text-slate-600">Controles: {[...(v?.controles ?? []).map((r) => rotuloDe(p.controles, r)), v?.outro_controle].filter(Boolean).join(", ")}</p>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {b.perigos && perigos.length === 0 && <p className="text-slate-600">Nenhum perigo marcado como presente.</p>}
      {b.epis && (
        <p>
          <span className="text-slate-500">EPIs:</span>{" "}
          {b.epis.nenhum
            ? "não requer"
            : [
                ...(b.epis.cadastro ?? []).map((e) => `${e.nome}${e.ca ? ` (CA ${e.ca})` : ""}`),
                ...(b.epis.selecionados ?? []).map((e) => rotuloDe(EPIS_ESPECIFICOS, e)),
                b.epis.outros,
              ].filter(Boolean).join(", ")}
        </p>
      )}
      {b.energias && b.energias.precisa != null && (
        <p>
          <span className="text-slate-500">Bloqueios:</span>{" "}
          {b.energias.precisa
            ? `${b.energias.fonte ?? ""} · bloqueio ${b.energias.executado ? "executado" : "NÃO executado"}${b.energias.cadeado_etiqueta ? ` · cadeado/etiqueta ${b.energias.cadeado_etiqueta}` : ""} · energia remanescente: ${b.energias.residual ? b.energias.residual_descricao || "sim" : "não"}${b.energias.fotos?.length ? ` · ${b.energias.fotos.length} foto(s) de evidência` : ""}`
            : "nenhuma energia a bloquear"}
        </p>
      )}
    </div>
  );
}
