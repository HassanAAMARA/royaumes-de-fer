import type { MapSchema } from "@colyseus/schema";
import type { Lord, WorldSnapshot } from "@realms/shared";
import { ArmyState, CastleState, HeroState, LordState, MapEventState, TreatyState, type WorldState } from "./schema/WorldState.ts";

type Fields = Record<string, unknown>;

/** N'écrit que les champs modifiés : chaque affectation génère un patch réseau. */
function assign(target: Fields, values: Fields) {
  for (const key in values) {
    if (target[key] !== values[key]) target[key] = values[key];
  }
}

function syncMap<Source, Target extends object>(
  map: MapSchema<Target>,
  source: Record<string, Source>,
  create: () => Target,
  update: (target: Target, value: Source) => void,
) {
  for (const key of Array.from(map.keys())) {
    if (!(key in source)) map.delete(key);
  }
  for (const [key, value] of Object.entries(source)) {
    let target = map.get(key);
    if (!target) {
      target = create();
      update(target, value);
      map.set(key, target);
    } else {
      update(target, value);
    }
  }
}

function updateLord(target: LordState, lord: Lord) {
  const { house, resources, upgrades, relics, ...fields } = lord;
  assign(target as unknown as Fields, { ...fields, houseJson: JSON.stringify(house), relics: relics.join(",") });
  assign(target.resources as unknown as Fields, { ...resources });
  assign(target.upgrades as unknown as Fields, { ...upgrades });
}

function updateFlat(target: object, value: object) {
  assign(target as Fields, { ...value });
}

/** Reflète l'état de la simulation dans le schéma Colyseus synchronisé. */
export function syncState(state: WorldState, snapshot: WorldSnapshot) {
  assign(state as unknown as Fields, { gameTimeMs: snapshot.gameTimeMs, timeScale: snapshot.timeScale });
  syncMap(state.lords, snapshot.lords, () => new LordState(), updateLord);
  syncMap(state.armies, snapshot.armies, () => new ArmyState(), updateFlat);
  syncMap(state.treaties, snapshot.treaties, () => new TreatyState(), updateFlat);
  syncMap(state.castles, snapshot.castles, () => new CastleState(), updateFlat);
  syncMap(state.heroes, snapshot.heroes, () => new HeroState(), updateFlat);
  syncMap(state.mapEvents, snapshot.mapEvents, () => new MapEventState(), updateFlat);
}
