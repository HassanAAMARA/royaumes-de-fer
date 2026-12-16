import { type House, parseCommand, sanitizeHouse, WorldSim } from "@realms/shared";
import type { ConnectionHandlers, GameConnection } from "./types";

const LOCAL_PLAYER_ID = "local";
const STEP_MS = 100;

/** Mode « Hors-ligne / Solo local » : la même simulation que le serveur, exécutée dans le navigateur. */
export function createOfflineConnection(house: House, handlers: ConnectionHandlers): GameConnection {
  const sim = new WorldSim({ allowTimeScale: true });
  // Même validation que le serveur : une Maison sauvegardée avant l'étape 5 reçoit un Seigneur par défaut.
  sim.addPlayer(LOCAL_PLAYER_ID, sanitizeHouse(house) ?? house);
  // Outil de test (développement) : mise en scène directe de la simulation locale.
  if (process.env.NODE_ENV !== "production") Object.assign(window, { __realmsSim: sim });

  const flush = () => {
    handlers.onSnapshot(sim.snapshot());
    for (const event of sim.drainEvents()) {
      if (event.type !== "notice" || event.to === LOCAL_PLAYER_ID) handlers.onEvent(event);
    }
  };

  let last = performance.now();
  const timer = window.setInterval(() => {
    const now = performance.now();
    // Onglet en arrière-plan : on plafonne le rattrapage pour éviter une avalanche de ticks.
    sim.step(Math.min(now - last, 5_000));
    last = now;
    flush();
  }, STEP_MS);
  flush();

  return {
    mode: "offline",
    playerId: LOCAL_PLAYER_ID,
    send(command) {
      const parsed = parseCommand(command);
      if (parsed) sim.handleCommand(LOCAL_PLAYER_ID, parsed);
      flush();
    },
    close() {
      window.clearInterval(timer);
    },
  };
}
