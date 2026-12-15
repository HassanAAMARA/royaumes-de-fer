import { parseCommand, sanitizeHouse, SEAT_IDS, WorldSim } from "@realms/shared";
import { type Client, Room, ServerError } from "colyseus";
import { WorldState } from "./schema/WorldState.ts";
import { syncState } from "./syncState.ts";

const SIMULATION_INTERVAL_MS = 100;
const PATCH_RATE_MS = 100;

/**
 * Salle unique du monde. La logique de jeu vit dans WorldSim (@realms/shared) ;
 * la salle se contente d'y relayer les commandes et d'en refléter l'état.
 */
export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = SEAT_IDS.length;
  state = new WorldState();

  private sim = new WorldSim({ allowTimeScale: process.env.NODE_ENV !== "production" });

  onCreate() {
    this.setPatchRate(PATCH_RATE_MS);
    syncState(this.state, this.sim.state);

    this.onMessage("command", (client: Client, payload: unknown) => {
      const command = parseCommand(payload);
      if (command) this.sim.handleCommand(client.sessionId, command);
    });

    this.setSimulationInterval((deltaMs) => this.update(deltaMs), SIMULATION_INTERVAL_MS);
  }

  onJoin(client: Client, options?: { house?: unknown }) {
    const house = sanitizeHouse(options?.house);
    if (!house) throw new ServerError(400, "Maison invalide.");

    const result = this.sim.addPlayer(client.sessionId, house);
    if (!result.ok) throw new ServerError(409, result.reason);

    this.flush();
    console.log(`[world] ${house.name} rejoint le royaume (${client.sessionId}) à ${result.lord.seatId}`);
  }

  onLeave(client: Client) {
    const name = this.sim.state.lords[client.sessionId]?.house.name;
    this.sim.removePlayer(client.sessionId);
    this.flush();
    console.log(`[world] ${name ?? client.sessionId} quitte le royaume`);
  }

  private update(deltaMs: number) {
    this.sim.step(deltaMs);
    this.flush();
  }

  private flush() {
    syncState(this.state, this.sim.state);
    for (const event of this.sim.drainEvents()) {
      if (event.type === "notice") {
        this.clients.find((client) => client.sessionId === event.to)?.send("event", event);
      } else {
        this.broadcast("event", event);
      }
    }
  }
}
