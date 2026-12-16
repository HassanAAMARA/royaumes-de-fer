import {
  SEATS,
  type Army,
  type Command,
  type Hero,
  type Lord,
  type NoticeTone,
  type SeatId,
  type WorldEvent,
  type WorldSnapshot,
} from "@realms/shared";
import { create } from "zustand";
import { emitCombatEvent } from "@/game/lord/combatFeel";
import { describeEvent } from "@/network/describeEvent";
import { structuralShare } from "@/network/structuralShare";
import type { ConnectionMode, GameConnection } from "@/network/types";

export type ConnectionStatus = "connecting" | ConnectionMode;

export interface Toast {
  id: number;
  tone: NoticeTone | "betrayal";
  message: string;
}

export interface BetrayalAlert {
  id: number;
  betrayerId: string;
  victimId: string;
  betrayerName: string;
  victimName: string;
  /** performance.now() au moment de la trahison, pour les effets 3D. */
  at: number;
}

export interface SuccessionAlert {
  id: number;
  kind: "fallen" | "restored";
  houseName: string;
  /** Maison victorieuse (chute) ou château repris (restauration). */
  detail: string;
}

export type CameraMode = "strategic" | "embodied";

const MAX_TOASTS = 5;
const TOAST_MS = 6_000;

interface WorldStoreState {
  status: ConnectionStatus;
  offlineReason: string | null;
  connection: GameConnection | null;
  playerId: string | null;
  snapshot: WorldSnapshot | null;
  selectedArmyId: string | null;
  /** Le Seigneur du joueur est sélectionné (exclusif avec un régiment). */
  heroSelected: boolean;
  /** Vue Stratégique (orbitale) ou Vue Incarnée (3e personne derrière le Seigneur). */
  cameraMode: CameraMode;
  toasts: Toast[];
  betrayal: BetrayalAlert | null;
  succession: SuccessionAlert | null;
  /**
   * Demande de recentrage de la caméra (campement, château assiégé…).
   * `distance` et `elevation` (radians) reculent et relèvent la vue : sans eux, le zoom actuel est gardé.
   */
  cameraFocus: { id: number; x: number; z: number; distance?: number; elevation?: number } | null;

  attach(connection: GameConnection, offlineReason: string | null): void;
  detach(): void;
  receiveSnapshot(snapshot: WorldSnapshot): void;
  receiveEvent(event: WorldEvent): void;
  send(command: Command): void;
  selectArmy(armyId: string | null): void;
  selectHero(selected: boolean): void;
  clearSelection(): void;
  setCameraMode(mode: CameraMode): void;
  toggleCameraMode(): void;
  pushToast(tone: Toast["tone"], message: string): void;
  dismissToast(id: number): void;
  clearBetrayal(): void;
  clearSuccession(): void;
  focusCamera(x: number, z: number, frame?: { distance: number; elevation: number }): void;
}

let nextId = 1;

export const useWorldStore = create<WorldStoreState>()((set, get) => ({
  status: "connecting",
  offlineReason: null,
  connection: null,
  playerId: null,
  snapshot: null,
  selectedArmyId: null,
  heroSelected: false,
  cameraMode: "strategic",
  toasts: [],
  betrayal: null,
  succession: null,
  cameraFocus: null,

  attach: (connection, offlineReason) =>
    set({ connection, status: connection.mode, playerId: connection.playerId, offlineReason }),

  detach: () =>
    set({ connection: null, status: "connecting", playerId: null, snapshot: null, selectedArmyId: null, heroSelected: false, cameraMode: "strategic" }),

  receiveSnapshot: (incoming) =>
    set((state) => {
      const snapshot = structuralShare(state.snapshot, incoming);
      const selected = state.selectedArmyId;
      const heroAlive = !!state.playerId && !!snapshot?.heroes[state.playerId]?.alive;
      return {
        snapshot,
        selectedArmyId: selected && snapshot?.armies[selected] ? selected : null,
        heroSelected: state.heroSelected && heroAlive,
      };
    }),

  receiveEvent: (event) => {
    const { snapshot, playerId } = get();
    if (!snapshot || !playerId) return;
    if (event.type === "heroStrike" || event.type === "heroParry") return emitCombatEvent(event);

    if (event.type === "betrayal") {
      set({
        betrayal: {
          id: nextId++,
          betrayerId: event.betrayerId,
          victimId: event.victimId,
          betrayerName: snapshot.lords[event.betrayerId]?.house.name ?? "Une Maison",
          victimName: snapshot.lords[event.victimId]?.house.name ?? "son allié",
          at: performance.now(),
        },
      });
    }

    const houseName = snapshot.lords[playerId]?.house.name ?? "votre Maison";
    if (event.type === "lordFallen" && event.lordId === playerId) {
      const killer = snapshot.lords[event.killerId]?.house.name ?? "l'ennemi";
      set({ succession: { id: nextId++, kind: "fallen", houseName, detail: killer }, selectedArmyId: null });
      get().focusCamera(event.campX, event.campZ);
    }
    if (event.type === "heroFallen" && event.lordId === playerId) {
      const hero = snapshot.heroes[playerId];
      set({ cameraMode: "strategic", heroSelected: false });
      if (hero) get().focusCamera(hero.x, hero.z);
    }
    if (event.type === "heirRestored" && event.lordId === playerId) {
      set({ succession: { id: nextId++, kind: "restored", houseName, detail: SEATS[event.castleId].name } });
    }

    const toast = describeEvent(event, snapshot, playerId);
    if (toast) get().pushToast(toast.tone, toast.message);
  },

  send: (command) => get().connection?.send(command),

  selectArmy: (selectedArmyId) => set((state) => ({ selectedArmyId, heroSelected: selectedArmyId ? false : state.heroSelected })),

  selectHero: (heroSelected) => set((state) => ({ heroSelected, selectedArmyId: heroSelected ? null : state.selectedArmyId })),

  clearSelection: () => set((state) => ({ selectedArmyId: null, heroSelected: state.cameraMode === "embodied" })),

  setCameraMode: (cameraMode) => set({ cameraMode }),

  toggleCameraMode: () => {
    const { cameraMode, snapshot, playerId } = get();
    if (cameraMode === "embodied") return set({ cameraMode: "strategic" });
    const hero = playerId ? snapshot?.heroes[playerId] : undefined;
    if (!hero?.alive) {
      get().pushToast("error", "Votre Seigneur est tombé : attendez que son Héritier reprenne l'épée.");
      return;
    }
    set({ cameraMode: "embodied", heroSelected: true, selectedArmyId: null });
  },

  pushToast: (tone, message) => {
    const id = nextId++;
    set((state) => ({ toasts: [...state.toasts, { id, tone, message }].slice(-MAX_TOASTS) }));
    setTimeout(() => get().dismissToast(id), TOAST_MS);
  },

  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  clearBetrayal: () => set({ betrayal: null }),

  clearSuccession: () => set({ succession: null }),

  focusCamera: (x, z, frame) => set({ cameraFocus: { id: nextId++, x, z, distance: frame?.distance, elevation: frame?.elevation } }),
}));

/* ------------------------------ Sélecteurs ------------------------------ */

type S = WorldStoreState;

export const selectMe = (s: S): Lord | null => (s.playerId && s.snapshot?.lords[s.playerId]) || null;

export const selectGameTime = (s: S) => s.snapshot?.gameTimeMs ?? 0;

export const selectMyHero = (s: S): Hero | null => (s.playerId && s.snapshot?.heroes[s.playerId]) || null;

/** Régiments qui suivent actuellement le Seigneur du joueur (4 au plus). */
export const selectEscortCount = (s: S): number => (s.snapshot && s.playerId ? Object.values(s.snapshot.armies).filter((a) => a.ownerId === s.playerId && a.role === "escort").length : 0);

/** Maison qui tient actuellement ce château (pas forcément celle dont c'est le siège ancestral). */
export function castleOwner(snapshot: WorldSnapshot | null, seatId: SeatId): Lord | null {
  const ownerId = snapshot?.castles[seatId]?.ownerId;
  return (ownerId && snapshot?.lords[ownerId]) || null;
}

export function armiesOf(snapshot: WorldSnapshot | null, lordId: string | null): Army[] {
  if (!snapshot || !lordId) return [];
  return Object.values(snapshot.armies).filter((a) => a.ownerId === lordId);
}
