import { pageCtxWith } from "@/lib/page";
import { MoveFlow } from "../MoveFlow";

export default async function PutawayScreen() {
  await pageCtxWith(["putaway"]);
  return <MoveFlow mode="putaway" />;
}
