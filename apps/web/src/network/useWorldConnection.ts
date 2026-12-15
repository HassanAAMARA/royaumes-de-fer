"use client";

import type { House } from "@realms/shared";
import { useEffect } from "react";
import { useWorldStore } from "@/stores/worldStore";
import { connectToWorld } from "./connect";
import type { ConnectionHandlers, GameConnection } from "./types";

/** Ouvre la connexion au monde pour la Maison donnée et la referme au démontage. */
export function useWorldConnection(house: House | null) {
  useEffect(() => {
    if (!house) return;
    const store = useWorldStore.getState();
    let cancelled = false;
    let connection: GameConnection | null = null;

    const handlers: ConnectionHandlers = {
      onSnapshot: (snapshot) => !cancelled && store.receiveSnapshot(snapshot),
      onEvent: (event) => !cancelled && store.receiveEvent(event),
      onDisconnect: (reason) => {
        if (cancelled) return;
        store.pushToast("error", `${reason} Bascule en mode solo local…`);
        connection = null;
        store.detach();
        void open();
      },
    };

    const open = async () => {
      const result = await connectToWorld(house, handlers);
      if (cancelled) {
        result.connection.close();
        return;
      }
      connection = result.connection;
      store.attach(result.connection, result.fallbackReason);
    };

    // Différé d'un tick : le double montage du StrictMode est annulé avant d'ouvrir
    // une connexion qui occuperait un château le temps de se refermer.
    const timer = setTimeout(() => void open(), 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      connection?.close();
      store.detach();
    };
  }, [house]);
}
