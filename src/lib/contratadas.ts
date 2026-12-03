import { nomeArquivo } from "./acoes";

export type Situacao = {
  worker_id: string;
  full_name: string;
  job_role: string | null;
  active: boolean;
  integration_on: string | null;
  liberado: boolean;
  motivos: string[];
};

/** Caminho do arquivo de um documento da contratada no bucket "documentos". */
export const caminhoDocContratada = (org: string, contratada: string, nome: string) =>
  `${org}/contratadas/${contratada}/${nomeArquivo(nome)}`;
