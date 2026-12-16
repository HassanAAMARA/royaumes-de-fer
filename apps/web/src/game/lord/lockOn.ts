import { CASTLE_RADIUS, castleTargetId, EXECUTE_THRESHOLD, heroDisplayName, heroTargetId, SEAT_IDS, SEATS, UNITS } from "@realms/shared";
import type { useWorldStore } from "@/stores/worldStore";
import { relationTo } from "../units/relations";

type StoreState = ReturnType<typeof useWorldStore.getState>;

/** Portée du verrouillage et demi-angle du cône de visée (devant la caméra). */
export const LOCK_RANGE = 48;
const LOCK_HALF_ANGLE = 1.05;
const EXECUTE_PROMPT = "R : COUP DE GRÂCE";
/** Une cible verrouillée à la main se perd au-delà de cette distance. */
const LOCK_KEEP_RANGE = LOCK_RANGE * 1.35;

export interface LockTarget {
  /** Id de régiment, « hero:<id> » ou « castle:<siège> » (même forme que `heroCharge`). */
  id: string;
  kind: "army" | "hero" | "castle";
  x: number;
  z: number;
  /** Rayon de la cible : le contact se prend au pied des remparts, pas au centre du château. */
  reach: number;
  title: string;
  subtitle: string;
  score: number;
}

/** État mutable de la visée (lu chaque frame, sans re-render React). */
export const lockOn = {
  targetId: null as string | null,
  /** Vrai si le joueur a choisi la cible (Tab) : on ne la remplace plus automatiquement. */
  manual: false,
  /** Charge en cours (F) : le Seigneur marche sur sa cible jusqu'au contact (le serveur la poursuit). */
  charging: false,
};

function angleBetween(a: number, b: number) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** Ennemis visables autour du Seigneur, du plus pertinent (proche et dans l'axe) au moins pertinent. */
export function lockCandidates(state: StoreState, x: number, z: number, yaw: number, keepId: string | null = null): LockTarget[] {
  const { snapshot, playerId } = state;
  if (!snapshot || !playerId) return [];
  const targets: LockTarget[] = [];
  const consider = (target: Omit<LockTarget, "score">, ownerId: string) => {
    if (relationTo(state, ownerId) !== "enemy") return;
    const distance = Math.max(0, Math.hypot(target.x - x, target.z - z) - target.reach);
    const angle = angleBetween(Math.atan2(target.x - x, target.z - z), yaw);
    const kept = target.id === keepId;
    if (distance > (kept ? LOCK_KEEP_RANGE : LOCK_RANGE) || (!kept && angle > LOCK_HALF_ANGLE)) return;
    targets.push({ ...target, score: distance + angle * 22 });
  };

  for (const army of Object.values(snapshot.armies)) {
    const house = snapshot.lords[army.ownerId]?.house;
    if (!house || army.count <= 0) continue;
    consider(
      {
        id: army.id,
        kind: "army",
        x: army.x,
        z: army.z,
        reach: 0,
        title: `${UNITS[army.unit].label} de ${house.name}`,
        subtitle:
          army.count / UNITS[army.unit].size <= EXECUTE_THRESHOLD
            ? `${Math.ceil(army.count)} soldats · ${EXECUTE_PROMPT}`
            : `${Math.ceil(army.count)} soldats${army.fighting ? " · au combat" : ""}`,
      },
      army.ownerId,
    );
  }
  for (const hero of Object.values(snapshot.heroes)) {
    const house = snapshot.lords[hero.ownerId]?.house;
    if (!house || !hero.alive) continue;
    consider(
      {
        id: heroTargetId(hero.id),
        kind: "hero",
        x: hero.x,
        z: hero.z,
        reach: 0,
        title: heroDisplayName(house.lord.name, hero.generation),
        subtitle: hero.hp / hero.maxHp <= EXECUTE_THRESHOLD ? `${Math.ceil(hero.hp)} PV · ${EXECUTE_PROMPT}` : `Seigneur de la Maison ${house.name} · ${Math.ceil(hero.hp)} PV`,
      },
      hero.ownerId,
    );
  }
  // Les châteaux ennemis se chargent aussi : le Seigneur monte à l'assaut, sa suite assiège avec lui.
  for (const seatId of SEAT_IDS) {
    const castle = snapshot.castles[seatId];
    const house = castle ? snapshot.lords[castle.ownerId]?.house : undefined;
    if (!castle || !house) continue;
    consider(
      {
        id: castleTargetId(seatId),
        kind: "castle",
        x: SEATS[seatId].x,
        z: SEATS[seatId].z,
        reach: CASTLE_RADIUS,
        title: SEATS[seatId].name,
        subtitle: `Château de la Maison ${house.name} · ${Math.ceil(castle.hp)} PV`,
      },
      castle.ownerId,
    );
  }
  return targets.sort((a, b) => a.score - b.score);
}
