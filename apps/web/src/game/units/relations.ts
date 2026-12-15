import { findTreatyBetween } from "@realms/shared";
import type { useWorldStore } from "@/stores/worldStore";

export type Relation = "own" | "ally" | "enemy";

export const RELATION_COLORS: Record<Relation, string> = {
  own: "#63d47f",
  ally: "#f2c14e",
  enemy: "#e2533d",
};

type StoreState = ReturnType<typeof useWorldStore.getState>;

export function relationTo(state: StoreState, lordId: string | undefined): Relation {
  const { playerId, snapshot } = state;
  if (!lordId || !playerId || !snapshot) return "enemy";
  if (lordId === playerId) return "own";
  return findTreatyBetween(snapshot.treaties, playerId, lordId)?.status === "active" ? "ally" : "enemy";
}
