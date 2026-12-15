import type { House } from "@realms/shared";
import { createOfflineConnection } from "./offlineConnection";
import { connectOnline } from "./onlineConnection";
import type { ConnectionHandlers, GameConnection } from "./types";

const ONLINE_TIMEOUT_MS = 2_500;

export interface ConnectResult {
  connection: GameConnection;
  /** Raison du repli hors-ligne, le cas échéant. */
  fallbackReason: string | null;
}

/** Tente le serveur Colyseus, puis se replie automatiquement sur la simulation solo locale. */
export async function connectToWorld(house: House, handlers: ConnectionHandlers): Promise<ConnectResult> {
  try {
    const connection = await connectOnline(house, handlers, ONLINE_TIMEOUT_MS);
    return { connection, fallbackReason: null };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    const reason = !detail || detail === "Serveur injoignable" ? "Serveur injoignable" : `Serveur injoignable (${detail})`;
    return { connection: createOfflineConnection(house, handlers), fallbackReason: reason };
  }
}
