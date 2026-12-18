import { schema, t, type SchemaType } from "@colyseus/schema";

export const ResourcesState = schema(
  {
    // float64 : les stocks s'accumulent par fractions (0,25 Influence/tick…).
    gold: t.float64(),
    food: t.float64(),
    steel: t.float64(),
    influence: t.float64(),
  },
  "ResourcesState",
);
export type ResourcesState = SchemaType<typeof ResourcesState>;

export const UpgradesState = schema(
  {
    walls: t.uint8(),
    forge: t.uint8(),
    barracks: t.uint8(),
  },
  "UpgradesState",
);
export type UpgradesState = SchemaType<typeof UpgradesState>;

export const LordState = schema(
  {
    id: t.string(),
    kind: t.string(),
    /** La Maison (unions de bonus comprises) change rarement : sérialisée en JSON. */
    houseJson: t.string(),
    seatId: t.string(),
    resources: ResourcesState,
    oathbreakerUntilMs: t.number(),
    frenzyUntilMs: t.number(),
    starving: t.boolean(),
    exiled: t.boolean(),
    campX: t.number(),
    campZ: t.number(),
    unrestUntilMs: t.number(),
    fervorUntilMs: t.number(),
    councilId: t.string(),
    councilExpiresMs: t.number(),
    nextCouncilMs: t.number(),
    swornEnemyId: t.string(),
    swornCastleId: t.string(),
    upgrades: UpgradesState,
    /** Reliques du Seigneur, séparées par des virgules. */
    relics: t.string(),
  },
  "LordState",
);
export type LordState = SchemaType<typeof LordState>;

export const HeroState = schema(
  {
    id: t.string(),
    ownerId: t.string(),
    x: t.number(),
    z: t.number(),
    heading: t.number(),
    moving: t.boolean(),
    targetX: t.number(),
    targetZ: t.number(),
    hp: t.number(),
    maxHp: t.number(),
    fighting: t.boolean(),
    alive: t.boolean(),
    respawnAtMs: t.number(),
    generation: t.number(),
    engagedId: t.string(),
    stamina: t.number(),
    /** Posture de combat (frappe, esquive, garde…), "" si libre ; poseSeq rejoue la même posture. */
    pose: t.string(),
    poseSeq: t.number(),
    guarding: t.boolean(),
    dodgeReadyAtMs: t.number(),
  },
  "HeroState",
);
export type HeroState = SchemaType<typeof HeroState>;

export const ArmyState = schema(
  {
    id: t.string(),
    ownerId: t.string(),
    unit: t.string(),
    count: t.number(),
    x: t.number(),
    z: t.number(),
    moving: t.boolean(),
    targetX: t.number(),
    targetZ: t.number(),
    heading: t.number(),
    fighting: t.boolean(),
    siegeTargetId: t.string(),
    chaseTargetId: t.string(),
    engagedId: t.string(),
    besieging: t.boolean(),
    /** "garrison" (garde du château) ou "escort" (suite du Seigneur). */
    role: t.string(),
  },
  "ArmyState",
);
export type ArmyState = SchemaType<typeof ArmyState>;

export const CastleState = schema(
  {
    id: t.string(),
    ownerId: t.string(),
    hp: t.number(),
    maxHp: t.number(),
    besieged: t.boolean(),
  },
  "CastleState",
);
export type CastleState = SchemaType<typeof CastleState>;

export const TreatyState = schema(
  {
    id: t.string(),
    proposerId: t.string(),
    targetId: t.string(),
    status: t.string(),
    sinceMs: t.number(),
  },
  "TreatyState",
);
export type TreatyState = SchemaType<typeof TreatyState>;

export const MapEventState = schema(
  {
    id: t.string(),
    kind: t.string(),
    x: t.number(),
    z: t.number(),
    radius: t.number(),
    gold: t.number(),
    food: t.number(),
    steel: t.number(),
    spawnedMs: t.number(),
    expiresMs: t.number(),
    claimantId: t.string(),
    progressMs: t.number(),
    contested: t.boolean(),
  },
  "MapEventState",
);
export type MapEventState = SchemaType<typeof MapEventState>;

export const WorldState = schema(
  {
    gameTimeMs: t.number(),
    timeScale: t.number(),
    lords: t.map(LordState),
    armies: t.map(ArmyState),
    treaties: t.map(TreatyState),
    castles: t.map(CastleState),
    heroes: t.map(HeroState),
    mapEvents: t.map(MapEventState),
  },
  "WorldState",
);
export type WorldState = SchemaType<typeof WorldState>;
