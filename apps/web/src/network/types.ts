import type { Command, WorldEvent, WorldSnapshot } from "@realms/shared";

export type ConnectionMode = "online" | "offline";

export interface ConnectionHandlers {
  onSnapshot(snapshot: WorldSnapshot): void;
  onEvent(event: WorldEvent): void;
  /** La connexion est perdue définitivement (le serveur a fermé ou est tombé). */
  onDisconnect(reason: string): void;
}

/** Interface commune au serveur Colyseus et à la simulation solo locale. */
export interface GameConnection {
  readonly mode: ConnectionMode;
  readonly playerId: string;
  send(command: Command): void;
  close(): void;
}
