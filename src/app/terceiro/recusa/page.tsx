import Link from "next/link";
import { RecusaPagina } from "@/components/recusa/RecusaPagina";

export default function Page() {
  return (
    <div>
      <Link href="/terceiro" className="text-sm text-emerald-700 underline">← Portal do terceiro</Link>
      <div className="mt-3">
        <RecusaPagina />
      </div>
    </div>
  );
}
