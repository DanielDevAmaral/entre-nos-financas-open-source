import { redirect } from "next/navigation";

// /copiloto abre o app já na aba Copiloto (o menu é por ?view=).
export default function CopilotoPage() {
  redirect("/?view=copiloto");
}
