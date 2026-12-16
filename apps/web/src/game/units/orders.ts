import { castleTargetId, clampToMap, getNavGrid, riversFrozen, type SeatId } from "@realms/shared";
import { useWorldStore } from "@/stores/worldStore";
import { terrain } from "../world/heightmap";

function selected() {
  const store = useWorldStore.getState();
  const army = store.selectedArmyId ? store.snapshot?.armies[store.selectedArmyId] : undefined;
  return army && army.ownerId === store.playerId ? { store, army } : null;
}

/** Le Seigneur sélectionné marche vers (x, z) en contournant l'eau. */
export function orderHeroTo(x: number, z: number) {
  const store = useWorldStore.getState();
  const [tx, tz] = clampToMap(x, z);
  const frozen = riversFrozen(store.snapshot?.gameTimeMs ?? 0);
  if (!getNavGrid().isPassable(tx, tz, frozen)) {
    store.pushToast("error", terrain.isRiver(tx, tz) ? "La rivière n'est franchissable qu'une fois gelée, en plein hiver." : "Votre Seigneur ne sait pas marcher sur l'eau.");
    return;
  }
  store.send({ type: "heroMove", x: tx, z: tz });
}

/** Vue Incarnée : les clics servent au combat (frappe, garde), plus aux ordres de marche du Seigneur. */
const embodiedCombat = () => useWorldStore.getState().cameraMode === "embodied";

/** Ordonne au régiment (ou au Seigneur) sélectionné de marcher vers (x, z). Le serveur recalcule et valide le trajet. */
export function orderSelectedArmyTo(x: number, z: number) {
  if (useWorldStore.getState().heroSelected) return embodiedCombat() ? undefined : orderHeroTo(x, z);
  const current = selected();
  if (!current) return;
  const { store, army } = current;

  const [tx, tz] = clampToMap(x, z);
  const frozen = riversFrozen(store.snapshot?.gameTimeMs ?? 0);
  if (!getNavGrid().isPassable(tx, tz, frozen)) {
    const message = terrain.isRiver(tx, tz)
      ? "La rivière n'est franchissable qu'une fois gelée, en plein hiver."
      : "Vos soldats ne savent pas marcher sur l'eau.";
    store.pushToast("error", message);
    return;
  }
  store.send({ type: "move", armyId: army.id, x: tx, z: tz });
}

/** Clic droit sur un château : siège s'il est ennemi, sinon marche jusqu'à ses portes. */
export function orderSelectedArmyToCastle(castleId: SeatId, x: number, z: number) {
  const state = useWorldStore.getState();
  if (state.heroSelected) {
    if (embodiedCombat()) return true;
    // Château ennemi : le Seigneur monte à l'assaut et sa suite assiège avec lui.
    const owner = state.snapshot?.castles[castleId]?.ownerId;
    if (owner && owner !== state.playerId && !isAlly(owner)) state.send({ type: "heroCharge", targetId: castleTargetId(castleId) });
    else orderHeroTo(x, z);
    return true;
  }
  const current = selected();
  if (!current) return false;
  const { store, army } = current;
  const castle = store.snapshot?.castles[castleId];
  if (!castle) return false;
  if (castle.ownerId === store.playerId || isAlly(castle.ownerId)) {
    orderSelectedArmyTo(x, z);
    return true;
  }
  store.send({ type: "siege", armyId: army.id, castleId });
  return true;
}

/** Clic droit sur un régiment ennemi : poursuite jusqu'au contact. */
export function orderSelectedArmyToChase(targetArmyId: string) {
  const store = useWorldStore.getState();
  if (store.heroSelected) {
    const target = store.snapshot?.armies[targetArmyId];
    if (!target || embodiedCombat()) return;
    // Régiment ennemi : charge (la suite attaque la même cible) ; régiment ami : simple marche.
    if (target.ownerId === store.playerId || isAlly(target.ownerId)) orderHeroTo(target.x, target.z);
    else store.send({ type: "heroCharge", targetId: targetArmyId });
    return;
  }
  const current = selected();
  if (!current || current.army.id === targetArmyId) return;
  const target = current.store.snapshot?.armies[targetArmyId];
  if (!target) return;
  if (target.ownerId === current.store.playerId || isAlly(target.ownerId)) {
    orderSelectedArmyTo(target.x, target.z);
    return;
  }
  current.store.send({ type: "chase", armyId: current.army.id, targetArmyId });
}

function isAlly(lordId: string) {
  const { snapshot, playerId } = useWorldStore.getState();
  if (!snapshot || !playerId) return false;
  return Object.values(snapshot.treaties).some(
    (t) => t.status === "active" && ((t.proposerId === playerId && t.targetId === lordId) || (t.targetId === playerId && t.proposerId === lordId)),
  );
}
