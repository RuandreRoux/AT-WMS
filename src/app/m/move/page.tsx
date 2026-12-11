import { pageCtxWith } from "@/lib/page";
import { MoveFlow } from "../MoveFlow";

export default async function MoveScreen() {
  await pageCtxWith(["move", "putaway"]);
  return <MoveFlow mode="move" />;
}
