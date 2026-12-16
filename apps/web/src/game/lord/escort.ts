import { selectEscortCount, useWorldStore } from "@/stores/worldStore";

/** Touche G : sans suite, appelle les régiments proches ; avec une suite, la renvoie défendre le château. */
export function toggleEscort() {
  const store = useWorldStore.getState();
  if (!store.playerId || !store.snapshot?.heroes[store.playerId]?.alive) {
    store.pushToast("error", "Votre Seigneur est tombé : nul ne peut le suivre pour l'instant.");
    return;
  }
  store.send({ type: selectEscortCount(store) > 0 ? "dismissEscort" : "callEscort" });
}
