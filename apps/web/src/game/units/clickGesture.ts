import type { ThreeEvent } from "@react-three/fiber";

const CLICK_TOLERANCE_PX = 6;

export const LEFT_BUTTON = 0;
export const RIGHT_BUTTON = 2;

/**
 * Distingue un clic franc d'un glisser (qui pilote la caméra) : le rappel
 * n'est appelé que si le pointeur est relâché près de l'endroit pressé.
 */
export function createClickGesture(onClick: (event: ThreeEvent<PointerEvent>, button: number) => void) {
  let down: { button: number; x: number; y: number } | null = null;

  return {
    onPointerDown(event: ThreeEvent<PointerEvent>) {
      const { button, clientX, clientY } = event.nativeEvent;
      down = { button, x: clientX, y: clientY };
    },
    onPointerUp(event: ThreeEvent<PointerEvent>) {
      const start = down;
      down = null;
      const { button, clientX, clientY } = event.nativeEvent;
      if (!start || start.button !== button) return;
      if (Math.hypot(clientX - start.x, clientY - start.y) > CLICK_TOLERANCE_PX) return;
      event.stopPropagation();
      onClick(event, button);
    },
  };
}
