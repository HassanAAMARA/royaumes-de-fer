import { HERO_ACTIONS, type HeroActionId, type HeroPose, type StrikeKind } from "./combat";
import { ARMY_ROLES, type ArmyRole } from "./escort";
import { BONUS_OPTIONS, PRESET_HOUSES, SEAT_IDS, SIGIL_IDS, type House, type SeatId } from "./houses";
import {
  LORD_AURA_RADIUS,
  LORD_NAME_MAX,
  LORD_NAME_MIN,
  LORD_TRAIT_COUNT,
  LORD_TRAIT_IDS,
  type LordProfile,
  type LordTraitId,
} from "./lord";
import { SEATS } from "./map";
import { isUpgradeId, type RelicId, type RelicSource, type UpgradeId, type UpgradeLevels } from "./progression";
import type { ResourceAmounts } from "./resources";
import type { MapEventKind, VendettaCause, VendettaHow } from "./scenarios";
import { UNIT_TYPES, type UnitType } from "./units";

export type LordKind = "player" | "ai";

/** Maison présente sur la carte : joueur connecté ou seigneur IA d'un château libre. */
export interface Lord {
  id: string;
  kind: LordKind;
  house: House;
  seatId: SeatId;
  resources: ResourceAmounts;
  /** Fin du statut Parjure (temps de jeu), 0 si aucun. */
  oathbreakerUntilMs: number;
  /** Fin du bonus d'attaque du traître (temps de jeu), 0 si aucun. */
  frenzyUntilMs: number;
  starving: boolean;
  /** Héritier en exil : plus aucun château, un campement mobile à la place. */
  exiled: boolean;
  campX: number;
  campZ: number;
  /** Fin de la Tension (production réduite), 0 si aucune. */
  unrestUntilMs: number;
  /** Fin de la Ferveur des troupes (attaque accrue), 0 si aucune. */
  fervorUntilMs: number;
  /** Dilemme soumis au Conseil Restreint ("" si aucun). */
  councilId: string;
  councilExpiresMs: number;
  nextCouncilMs: number;
  /** Ennemi Juré : Maison qui a tué le Seigneur ou pris un château ("" si aucune). */
  swornEnemyId: string;
  /** Château perdu à l'origine de la vendetta ("" si elle vient d'un Seigneur tombé). */
  swornCastleId: string;
  /** Niveaux des améliorations achetées (0 à 3), valables pour tous les châteaux de la Maison. */
  upgrades: UpgradeLevels;
  /** Reliques portées par le Seigneur jusqu'à la fin de la partie. */
  relics: RelicId[];
}

/** Butin neutre posé sur la carte : le premier Seigneur qui tient la zone 15 s l'empoche. */
export interface MapEvent {
  id: string;
  kind: MapEventKind;
  x: number;
  z: number;
  radius: number;
  gold: number;
  food: number;
  steel: number;
  spawnedMs: number;
  expiresMs: number;
  /** Seigneur qui tient la zone ("" si personne). */
  claimantId: string;
  progressMs: number;
  /** Un rival hostile est dans la zone : le compte est suspendu. */
  contested: boolean;
}

/** Avatar du Seigneur d'un joueur sur la carte (id = id du joueur). */
export interface Hero {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  heading: number;
  moving: boolean;
  targetX: number;
  targetZ: number;
  hp: number;
  maxHp: number;
  fighting: boolean;
  alive: boolean;
  /** Retour de l'Héritier sur le champ de bataille (temps de jeu), 0 si vivant. */
  respawnAtMs: number;
  /** 1 pour le Seigneur fondateur, puis +1 à chaque héritier. */
  generation: number;
  /** Cible frappée au dernier tick : id de régiment, « hero:<id> » ou « castle:<siège> » ("" si aucune). */
  engagedId: string;
  /** Endurance (0 à STAMINA_MAX) : esquives, frappes lourdes et coups parés. */
  stamina: number;
  /** Posture de combat en cours (frappe, esquive, garde…), "" si libre. */
  pose: HeroPose;
  /** Incrémenté à chaque nouvelle posture : le client rejoue l'animation même si elle se répète. */
  poseSeq: number;
  guarding: boolean;
  /** Prochaine esquive possible (temps de jeu). */
  dodgeReadyAtMs: number;
}

export interface Castle {
  id: SeatId;
  ownerId: string;
  hp: number;
  maxHp: number;
  besieged: boolean;
}

export interface Army {
  id: string;
  ownerId: string;
  unit: UnitType;
  /** Soldats restants (fractionnaire pendant les combats). */
  count: number;
  x: number;
  z: number;
  moving: boolean;
  targetX: number;
  targetZ: number;
  /** Orientation en radians autour de Y. */
  heading: number;
  fighting: boolean;
  /** Château visé par un ordre de siège ("" si aucun). */
  siegeTargetId: string;
  /** Régiment poursuivi ("" si aucun). */
  chaseTargetId: string;
  /** Cible frappée au dernier tick : id de régiment ou « castle:<siège> » ("" si aucune). */
  engagedId: string;
  besieging: boolean;
  /** Garde du château (défaut) ou suite du Seigneur (4 régiments au plus). */
  role: ArmyRole;
}

export type TreatyStatus = "pending" | "active";

export interface Treaty {
  id: string;
  proposerId: string;
  targetId: string;
  status: TreatyStatus;
  /** Création (pending) ou signature (active), en temps de jeu. */
  sinceMs: number;
}

export interface WorldSnapshot {
  gameTimeMs: number;
  timeScale: number;
  lords: Record<string, Lord>;
  armies: Record<string, Army>;
  treaties: Record<string, Treaty>;
  castles: Record<string, Castle>;
  heroes: Record<string, Hero>;
  /** Événements de carte en cours (un seul à la fois). */
  mapEvents: Record<string, MapEvent>;
}

export type Command =
  | { type: "recruit"; unit: UnitType }
  | { type: "move"; armyId: string; x: number; z: number }
  | { type: "siege"; armyId: string; castleId: SeatId }
  | { type: "chase"; armyId: string; targetArmyId: string }
  | { type: "moveCamp"; armyId: string }
  | { type: "proposePact"; targetId: string }
  | { type: "respondPact"; treatyId: string; accept: boolean }
  | { type: "betray"; treatyId: string }
  | { type: "setTimeScale"; timeScale: number }
  /** Vue stratégique : le Seigneur marche jusqu'au point désigné (contourne l'eau). */
  | { type: "heroMove"; x: number; z: number }
  /** Vue incarnée : direction de marche continue (0, 0 = arrêt). */
  | { type: "heroSteer"; dx: number; dz: number }
  /** Le Seigneur charge une cible (régiment, « hero:<id> » ou « castle:<siège> ») ; "" annule la charge. Sa suite l'imite. */
  | { type: "heroCharge"; targetId: string }
  /** Change la mission d'un régiment : suivre le Seigneur (4 au plus) ou garder le château. */
  | { type: "setRole"; armyId: string; role: ArmyRole }
  /** Appelle en escorte les régiments proches du Seigneur (dans la limite de 4). */
  | { type: "callEscort" }
  /** Renvoie toute la suite défendre le château. */
  | { type: "dismissEscort" }
  /**
   * Vue incarnée : frappe légère, lourde, exécution, esquive, garde ou charge éclair.
   * (dx, dz) : direction visée ou d'esquive ; targetId : cible verrouillée.
   */
  | { type: "heroAction"; action: HeroActionId; targetId: string; dx: number; dz: number }
  | { type: "councilChoice"; councilId: string; choice: 0 | 1 }
  /** Achète le niveau suivant d'une amélioration du château. */
  | { type: "buyUpgrade"; upgrade: UpgradeId }
  /** Complète immédiatement un régiment entamé (hors combat) contre de l'Or et des Vivres. */
  | { type: "reinforce"; armyId: string };

/** Cible touchée par une frappe du Seigneur : régiment ou « hero:<id> ». */
export interface StrikeHit {
  id: string;
  x: number;
  z: number;
  damage: number;
  crit: boolean;
  /** Coup encaissé en garde (dégâts réduits). */
  blocked: boolean;
}

export type NoticeTone = "info" | "success" | "error";

export type WorldEvent =
  | { type: "notice"; to: string; tone: NoticeTone; message: string }
  | { type: "pactProposed"; treatyId: string; proposerId: string; targetId: string }
  | { type: "pactFormed"; a: string; b: string }
  | { type: "pactRefused"; proposerId: string; targetId: string; reason: string }
  | { type: "betrayal"; betrayerId: string; victimId: string }
  | { type: "armyDestroyed"; armyId: string; ownerId: string; killerId: string | null; bounty: number }
  | { type: "famine"; lordId: string }
  | { type: "siegeStarted"; castleId: SeatId; attackerId: string; ownerId: string }
  | { type: "castleCaptured"; castleId: SeatId; fromId: string; toId: string }
  | { type: "lordFallen"; lordId: string; killerId: string; campX: number; campZ: number }
  | { type: "lordEliminated"; lordId: string; houseName: string; killerId: string }
  | { type: "heirRestored"; lordId: string; castleId: SeatId }
  | { type: "offensive"; attackerId: string; targetLordId: string }
  | { type: "crowned"; lordId: string }
  | { type: "heroFallen"; lordId: string; killerId: string | null; fallenName: string; heirName: string; respawnInMs: number }
  | { type: "heroStrike"; heroId: string; strike: StrikeKind; x: number; z: number; heading: number; hits: StrikeHit[] }
  /** Parade parfaite : `attackerId` (régiment ou « hero:<id> ») est étourdi. */
  | { type: "heroParry"; heroId: string; attackerId: string; x: number; z: number; stunMs: number }
  | { type: "mapEventSpawned"; eventId: string; kind: MapEventKind; x: number; z: number }
  | { type: "mapEventClaimed"; eventId: string; kind: MapEventKind; lordId: string; gold: number; food: number; steel: number }
  | { type: "mapEventExpired"; eventId: string; kind: MapEventKind }
  /** `lordId` (un joueur) a désormais pour Ennemi Juré `enemyId`. */
  | { type: "vendettaSworn"; lordId: string; enemyId: string; cause: VendettaCause; castleId: SeatId | "" }
  | { type: "vendettaAvenged"; lordId: string; enemyId: string; how: VendettaHow; castleId: SeatId | "" }
  /** Duel gagné devant les portes : la garnison du château de `loserId` perd `damage` PV. */
  | { type: "siegeDuelWon"; lordId: string; loserId: string; castleId: SeatId; damage: number }
  | { type: "upgradeBought"; lordId: string; upgrade: UpgradeId; level: number }
  /** L'Assaut Final commence (25 min de jeu) : sièges +50 %, entretien doublé, vagues IA sans plafond. */
  | { type: "suddenDeath" }
  | { type: "relicFound"; lordId: string; relic: RelicId; source: RelicSource };

export function castlesOf(castles: Record<string, Castle>, lordId: string): Castle[] {
  return SEAT_IDS.map((id) => castles[id]).filter((c): c is Castle => c?.ownerId === lordId);
}

/** Château principal : le siège ancestral s'il est tenu, sinon le premier conquis. */
export function capitalOf(snapshot: Pick<WorldSnapshot, "castles">, lord: Lord): Castle | null {
  const ancestral = snapshot.castles[lord.seatId];
  if (ancestral?.ownerId === lord.id) return ancestral;
  return castlesOf(snapshot.castles, lord.id)[0] ?? null;
}

/** Point d'ancrage d'une Maison sur la carte : son château principal ou son campement. */
export function lordAnchor(snapshot: Pick<WorldSnapshot, "castles">, lord: Lord): { x: number; z: number; castleId: SeatId | null } {
  const capital = capitalOf(snapshot, lord);
  if (capital) return { ...SEATS[capital.id], castleId: capital.id };
  return { x: lord.campX, z: lord.campZ, castleId: null };
}

export function findTreatyBetween(treaties: Record<string, Treaty>, a: string, b: string): Treaty | undefined {
  return Object.values(treaties).find(
    (t) => (t.proposerId === a && t.targetId === b) || (t.proposerId === b && t.targetId === a),
  );
}

export function treatyPartner(treaty: Treaty, lordId: string): string {
  return treaty.proposerId === lordId ? treaty.targetId : treaty.proposerId;
}

/** Un régiment de `ownerId` en (x, z) bénéficie-t-il de l'aura d'un Seigneur ami (le sien ou un allié de sang) ? */
export function lordAuraCovers(snapshot: Pick<WorldSnapshot, "heroes" | "treaties">, ownerId: string, x: number, z: number): boolean {
  for (const hero of Object.values(snapshot.heroes)) {
    if (!hero.alive || Math.hypot(hero.x - x, hero.z - z) > LORD_AURA_RADIUS) continue;
    if (hero.ownerId === ownerId || findTreatyBetween(snapshot.treaties, hero.ownerId, ownerId)?.status === "active") return true;
  }
  return false;
}

/* ---------- Validation des entrées réseau (jamais de confiance envers le client) ---------- */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function parseCommand(input: unknown): Command | null {
  if (!isRecord(input)) return null;
  switch (input.type) {
    case "recruit":
      return UNIT_TYPES.includes(input.unit as UnitType) ? { type: "recruit", unit: input.unit as UnitType } : null;
    case "move":
      return isId(input.armyId) && isFiniteNumber(input.x) && isFiniteNumber(input.z)
        ? { type: "move", armyId: input.armyId, x: input.x, z: input.z }
        : null;
    case "proposePact":
      return isId(input.targetId) ? { type: "proposePact", targetId: input.targetId } : null;
    case "respondPact":
      return isId(input.treatyId) && typeof input.accept === "boolean"
        ? { type: "respondPact", treatyId: input.treatyId, accept: input.accept }
        : null;
    case "siege":
      return isId(input.armyId) && SEAT_IDS.includes(input.castleId as SeatId)
        ? { type: "siege", armyId: input.armyId, castleId: input.castleId as SeatId }
        : null;
    case "chase":
      return isId(input.armyId) && isId(input.targetArmyId)
        ? { type: "chase", armyId: input.armyId, targetArmyId: input.targetArmyId }
        : null;
    case "moveCamp":
      return isId(input.armyId) ? { type: "moveCamp", armyId: input.armyId } : null;
    case "betray":
      return isId(input.treatyId) ? { type: "betray", treatyId: input.treatyId } : null;
    case "setTimeScale":
      return isFiniteNumber(input.timeScale) ? { type: "setTimeScale", timeScale: input.timeScale } : null;
    case "heroMove":
      return isFiniteNumber(input.x) && isFiniteNumber(input.z) ? { type: "heroMove", x: input.x, z: input.z } : null;
    case "heroSteer": {
      if (!isFiniteNumber(input.dx) || !isFiniteNumber(input.dz)) return null;
      const length = Math.hypot(input.dx, input.dz);
      if (length < 1e-3) return { type: "heroSteer", dx: 0, dz: 0 };
      return { type: "heroSteer", dx: input.dx / length, dz: input.dz / length };
    }
    case "heroCharge":
      return typeof input.targetId === "string" && input.targetId.length <= 64 ? { type: "heroCharge", targetId: input.targetId } : null;
    case "setRole":
      return isId(input.armyId) && ARMY_ROLES.includes(input.role as ArmyRole)
        ? { type: "setRole", armyId: input.armyId, role: input.role as ArmyRole }
        : null;
    case "callEscort":
      return { type: "callEscort" };
    case "dismissEscort":
      return { type: "dismissEscort" };
    case "heroAction": {
      if (!HERO_ACTIONS.includes(input.action as HeroActionId)) return null;
      const targetId = input.targetId ?? "";
      if (typeof targetId !== "string" || targetId.length > 64) return null;
      const dx = input.dx ?? 0;
      const dz = input.dz ?? 0;
      if (!isFiniteNumber(dx) || !isFiniteNumber(dz)) return null;
      const length = Math.hypot(dx, dz);
      return {
        type: "heroAction",
        action: input.action as HeroActionId,
        targetId,
        dx: length < 1e-3 ? 0 : dx / length,
        dz: length < 1e-3 ? 0 : dz / length,
      };
    }
    case "councilChoice":
      return isId(input.councilId) && (input.choice === 0 || input.choice === 1)
        ? { type: "councilChoice", councilId: input.councilId, choice: input.choice }
        : null;
    case "buyUpgrade":
      return isUpgradeId(input.upgrade) ? { type: "buyUpgrade", upgrade: input.upgrade } : null;
    case "reinforce":
      return isId(input.armyId) ? { type: "reinforce", armyId: input.armyId } : null;
    default:
      return null;
  }
}

const DEFAULT_CUSTOM_LORD: LordProfile = { name: "Lord Sans-Nom", traits: ["strategist", "steward"] };

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f]/g, "").trim();
  return text.length > 0 && text.length <= max ? text : null;
}

/** Nom et exactement deux traits distincts ; null si l'entrée est invalide. */
export function sanitizeLord(input: unknown): LordProfile | null {
  if (!isRecord(input)) return null;
  const name = cleanText(input.name, LORD_NAME_MAX);
  if (!name || name.length < LORD_NAME_MIN || !Array.isArray(input.traits)) return null;
  const traits = input.traits.filter((t): t is LordTraitId => LORD_TRAIT_IDS.includes(t as LordTraitId));
  if (traits.length !== LORD_TRAIT_COUNT || input.traits.length !== LORD_TRAIT_COUNT || new Set(traits).size !== traits.length) return null;
  return { name, traits };
}

/**
 * Une Maison prédéfinie est reprise telle quelle ; une Maison personnalisée est vérifiée champ par champ.
 * Le Seigneur choisi par le joueur est validé à part : à défaut, celui de la Maison prédéfinie du siège.
 */
export function sanitizeHouse(input: unknown): House | null {
  if (!isRecord(input)) return null;
  const lord = sanitizeLord(input.lord);

  if (input.isCustom !== true) {
    const preset = PRESET_HOUSES.find((h) => h.id === input.id);
    return preset ? { ...preset, lord: lord ?? { ...preset.lord, traits: [...preset.lord.traits] } } : null;
  }

  const name = cleanText(input.name, 24);
  const motto = cleanText(input.motto, 48);
  const bonus = BONUS_OPTIONS.find((b) => JSON.stringify(b) === JSON.stringify(input.bonus));
  if (
    !name ||
    name.length < 2 ||
    !motto ||
    !isId(input.id) ||
    typeof input.primaryColor !== "string" ||
    !HEX_COLOR.test(input.primaryColor) ||
    typeof input.secondaryColor !== "string" ||
    !HEX_COLOR.test(input.secondaryColor) ||
    !SIGIL_IDS.includes(input.sigil as House["sigil"]) ||
    !SEAT_IDS.includes(input.seatId as SeatId) ||
    !bonus
  ) {
    return null;
  }

  return {
    id: input.id,
    name,
    motto,
    primaryColor: input.primaryColor,
    secondaryColor: input.secondaryColor,
    sigil: input.sigil as House["sigil"],
    bonus,
    seatId: input.seatId as SeatId,
    isCustom: true,
    lord: lord ?? { ...DEFAULT_CUSTOM_LORD, traits: [...DEFAULT_CUSTOM_LORD.traits] },
  };
}
