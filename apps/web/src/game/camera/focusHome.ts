import { lordAnchor } from "@realms/shared";
import { useWorldStore } from "@/stores/worldStore";

/** Recul et hauteur de la vue « mon château » : au-dessus des arbres, pas dans la pente. */
const HOME_DISTANCE = 150;
const HOME_ELEVATION = (54 * Math.PI) / 180;

/** Ramène la vue sur le château (ou le campement d'exil), en sortant de la Vue Incarnée. */
export function focusMyCastle() {
  const store = useWorldStore.getState();
  const lord = store.playerId && store.snapshot?.lords[store.playerId];
  if (!lord || !store.snapshot) return;
  if (store.cameraMode === "embodied") store.setCameraMode("strategic");
  const anchor = lordAnchor(store.snapshot, lord);
  store.focusCamera(anchor.x, anchor.z, { distance: HOME_DISTANCE, elevation: HOME_ELEVATION });
}
