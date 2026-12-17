import { Client, type Room } from "@colyseus/sdk";
import type { Army, Castle, Hero, House, Lord, MapEvent, Treaty, WorldEvent, WorldSnapshot } from "@realms/shared";
import type { ConnectionHandlers, GameConnection } from "./types";

export const WORLD_SERVER_URL = process.env.NEXT_PUBLIC_WORLD_SERVER_URL ?? "ws://localhost:2567";

type SyncedLord = Omit<Lord, "house"> & { houseJson: string };

interface SyncedState {
  gameTimeMs?: number;
  timeScale?: number;
  lords?: Record<string, SyncedLord>;
  armies?: Record<string, Army>;
  treaties?: Record<string, Treaty>;
  castles?: Record<string, Castle>;
  heroes?: Record<string, Hero>;
  mapEvents?: Record<string, MapEvent>;
}

/** Les Maisons voyagent en JSON dans le schéma : on ne les reparse que lorsqu'elles changent. */
const houseCache = new Map<string, House>();
function parseHouse(json: string): House {
  let house = houseCache.get(json);
  if (!house) {
    house = JSON.parse(json) as House;
    houseCache.set(json, house);
  }
  return house;
}

function toSnapshot(state: SyncedState): WorldSnapshot {
  const lords: Record<string, Lord> = {};
  for (const [id, { houseJson, ...lord }] of Object.entries(state.lords ?? {})) {
    if (houseJson) lords[id] = { ...lord, house: parseHouse(houseJson) };
  }
  return {
    gameTimeMs: state.gameTimeMs ?? 0,
    timeScale: state.timeScale ?? 1,
    lords,
    armies: state.armies ?? {},
    treaties: state.treaties ?? {},
    castles: state.castles ?? {},
    heroes: state.heroes ?? {},
    mapEvents: state.mapEvents ?? {},
  };
}

function timeout(ms: number) {
  return new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Serveur injoignable")), ms));
}

/** Rejoint la salle « world » du serveur Colyseus. Échoue si le serveur ne répond pas à temps. */
export async function connectOnline(house: House, handlers: ConnectionHandlers, timeoutMs: number): Promise<GameConnection> {
  const client = new Client(WORLD_SERVER_URL);
  const joining = client.joinOrCreate("world", { house });

  let room: Room;
  try {
    room = await Promise.race([joining, timeout(timeoutMs)]);
  } catch (error) {
    // Une connexion tardive ne doit pas laisser un fantôme occuper un château.
    joining.then((late) => late.leave()).catch(() => {});
    throw error;
  }

  let closedByUs = false;
  room.onStateChange((state) => handlers.onSnapshot(toSnapshot((state as { toJSON(): SyncedState }).toJSON())));
  room.onMessage("event", (event: WorldEvent) => handlers.onEvent(event));
  room.onLeave((code) => {
    if (!closedByUs) handlers.onDisconnect(`Connexion au serveur perdue (code ${code}).`);
  });

  return {
    mode: "online",
    playerId: room.sessionId,
    send(command) {
      room.send("command", command);
    },
    close() {
      closedByUs = true;
      room.leave().catch(() => {});
    },
  };
}
