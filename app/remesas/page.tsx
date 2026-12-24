import { redirect } from "next/navigation";

export default function Page() {
  redirect("/contabilidad-v2?tab=remesas");
}
