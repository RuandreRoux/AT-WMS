import { pageCtxWith } from "@/lib/page";
import { RefAdmin } from "../RefAdmin";

export const metadata = { title: "Containers" };

export default async function Page() {
  const ctx = await pageCtxWith("master.manage");
  return <RefAdmin ctx={ctx} kind="containers" />;
}
