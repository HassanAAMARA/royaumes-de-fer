import {
  CAPTURE_HP_RATIO,
  CASTLE_MAX_HP,
  CASTLE_RADIUS,
  castleTargetId,
  HEIR_RESOURCE_RATIO,
  SIEGE_RATE,
  siegeRange,
} from "../castles";
import {
  ARMY_STRIKE_RADIUS,
  COMBO_CANCEL_RATIO,
  COMBO_WINDOW_MS,
  DASH_COOLDOWN_MS,
  DASH_MAX_DISTANCE,
  DASH_SPEED,
  DASH_STOP_SHORT,
  DODGE_COOLDOWN_MS,
  DODGE_COST,
  DODGE_DISTANCE,
  DODGE_DURATION_MS,
  DODGE_INVULNERABLE_MS,
  EXECUTE_COOLDOWN_MS,
  EXECUTE_HEAL_RATIO,
  EXECUTE_INSPIRE_BONUS,
  EXECUTE_INSPIRE_MS,
  EXECUTE_INSPIRE_RADIUS,
  EXECUTE_RANGE,
  EXECUTE_THRESHOLD,
  GUARD_BLOCK_STAMINA,
  GUARD_BREAK_STUN_MS,
  GUARD_DAMAGE_REDUCTION,
  GUARD_SPEED_FACTOR,
  HERO_STRIKE_RADIUS,
  HIT_REACT_MS,
  inStrikeCone,
  nextComboStep,
  PARRY_POSE_MS,
  PARRY_STUN_MS,
  PASSIVE_ATTACK_DELAY_MS,
  PERFECT_PARRY_MS,
  planDash,
  STAMINA_MAX,
  STAMINA_REGEN_DELAY_MS,
  STAMINA_REGEN_PER_S,
  STRIKE_SPEED_FACTOR,
  STRIKES,
  type HeroActionId,
  type HeroPose,
  type StrikeKind,
} from "../combat";
import {
  COUNCIL_DILEMMAS,
  COUNCIL_MAX_INTERVAL_MS,
  COUNCIL_MIN_INTERVAL_MS,
  COUNCIL_TTL_MS,
  councilCost,
  FERVOR_ATTACK_BONUS,
  getDilemma,
  resolveChoiceEffect,
  type CouncilDilemma,
} from "../council";
import {
  BETRAYAL_ATTACK_BONUS,
  BETRAYAL_FRENZY_MS,
  OATHBREAKER_BOUNTY_GOLD,
  OATHBREAKER_MS,
  PACT_PROPOSAL_TTL_MS,
} from "../diplomacy";
import {
  addResources,
  findMissingResource,
  getProductionPerTick,
  getUnitCost,
  getUpkeepPerTick,
  subtractCost,
} from "../economy";
import {
  ESCORT_CALL_RADIUS,
  ESCORT_CATCHUP_DISTANCE,
  ESCORT_CATCHUP_SPEED,
  ESCORT_FOCUS_GRACE_MS,
  ESCORT_REPATH_DISTANCE,
  ESCORT_REPATH_INTERVAL_MS,
  ESCORT_REST_DISTANCE,
  ESCORT_SLOTS,
  GARRISON_APPROACH_RATIO,
  GARRISON_ENGAGE_RADIUS,
  GARRISON_LEASH_RADIUS,
  type ArmyRole,
} from "../escort";
import { getPresetHouseForSeat, SEAT_IDS, type House, type SeatId } from "../houses";
import {
  armySpeedMultiplier,
  HERO_DAMAGE_PER_TICK,
  HERO_DEFENSE,
  HERO_MAX_HP,
  HERO_RANGE,
  HERO_REGEN_PER_TICK,
  HERO_RESPAWN_MS,
  HERO_SIEGE_DAMAGE_PER_TICK,
  HERO_SPEED,
  HERO_STEER_TIMEOUT_MS,
  heroDisplayName,
  heroTargetId,
  LORD_AURA_ATTACK_BONUS,
  pactInfluenceCost,
  siegeDamageMultiplier,
} from "../lord";
import { clampToMap, rallyPoint, SEATS, seatFacing } from "../map";
import {
  BLACK_IRON_COMBO_BONUS,
  castleDefensePerTick,
  castleMaxHp,
  castleRegenPerTick,
  FORGE_ATTACK_BONUS,
  hasRelic,
  isSuddenDeath,
  maxEscortArmies,
  NO_UPGRADES,
  NORTH_CLOAK_DAMAGE_REDUCTION,
  reinforceCost,
  RELIC_IDS,
  SUDDEN_DEATH_AI_COOLDOWN_MS,
  SUDDEN_DEATH_SIEGE_BONUS,
  UPGRADES,
  upgradeCost,
  upkeepMultiplier,
  type RelicSource,
  type UpgradeId,
} from "../progression";
import { RESOURCE_IDS, STARTING_RESOURCES, TICK_MS } from "../resources";
import {
  MAP_EVENT_AI_MAX_DISTANCE,
  MAP_EVENT_CASTLE_CLEARANCE,
  MAP_EVENT_HOLD_MS,
  MAP_EVENT_INTERVAL_MS,
  MAP_EVENT_KINDS,
  MAP_EVENT_LIFETIME_MS,
  MAP_EVENT_RADIUS,
  MAP_EVENT_SPAWN_RADIUS,
  MAP_EVENTS,
  SIEGE_DUEL_CASTLE_LOSS,
  SIEGE_DUEL_COOLDOWN_MS,
  SIEGE_DUEL_RADIUS,
  VENDETTA_BONUS_GOLD,
  VENDETTA_BONUS_INFLUENCE,
  type VendettaCause,
  type VendettaHow,
} from "../scenarios";
import { getSeasonState, riversFrozen, type Season } from "../seasons";
import { getWorldTerrain } from "../terrain/heightmap";
import { getNavGrid, type Point } from "../terrain/navigation";
import { MAX_ARMIES_PER_LORD, UNITS, type UnitType } from "../units";
import {
  capitalOf,
  castlesOf,
  findTreatyBetween,
  lordAnchor,
  lordAuraCovers,
  treatyPartner,
  type Army,
  type Castle,
  type Command,
  type Hero,
  type Lord,
  type MapEvent,
  type NoticeTone,
  type StrikeHit,
  type WorldEvent,
  type WorldSnapshot,
} from "../world";
import { soldierDiscs } from "../formation";
import { steerHero } from "./heroMotion";
import { findHeroDetour } from "./heroPath";

const MAX_TIME_SCALE = 60;
/** Soldats tués par tick = effectif × attaque × COMBAT_RATE / défense adverse. */
const COMBAT_RATE = 0.04;
/** Part d'un régiment complet perdue à chaque tick de famine. */
const FAMINE_LOSS_PER_TICK = 0.02;
const ARMY_REMOVAL_THRESHOLD = 0.5;
/** Une cible poursuivie qui s'éloigne de plus de cette distance de la destination déclenche un nouveau trajet. */
const CHASE_REPATH_DISTANCE = 6;

/* Comportement des seigneurs IA (en temps de jeu). */
/** Avant ce délai, l'IA ne lance aucune offensive et épargne les nouveaux venus : le temps de lever une garnison. */
const AI_GRACE_MS = 300_000;
const AI_RECRUIT_INTERVAL_MS = 25_000;
const AI_MAX_ARMIES = 6;
const AI_ATTACK_THRESHOLD = 3;
const AI_OFFENSIVE_COOLDOWN_MS = 100_000;
/** Une offensive n'envoie pas toute l'armée d'un coup : les vagues se succèdent. */
const AI_OFFENSIVE_MAX_ARMIES = 3;
const AI_DEFENSE_RADIUS = 90;
const AI_UNIT_WEIGHTS: [UnitType, number][] = [
  ["infantry", 0.5],
  ["archer", 0.3],
  ["cavalry", 0.2],
];

/** Un campement d'exil se dresse loin des châteaux, à l'orée d'une forêt. */
const CAMP_MIN_CASTLE_DISTANCE = 55;
/** Le Seigneur se tient devant la porte de son château principal. */
const HERO_GATE_DISTANCE = 32;
/** Un Seigneur ennemi qui s'approche de la porte fait sortir Warrok. Au-delà, il regagne son poste. */
const HERO_DUEL_SALLY = 50;
const HERO_DUEL_LEASH = 105;
/** Les derniers dilemmes soumis ne reviennent pas tout de suite. */
const COUNCIL_MEMORY = 3;

function createRandom(initial: number) {
  let seed = initial >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Mover {
  x: number;
  z: number;
  heading: number;
}

export interface WorldSimOptions {
  /** Autorise l'accélération du temps (outil de développement). */
  allowTimeScale?: boolean;
  /** Graine des décisions aléatoires de l'IA (tests reproductibles). */
  seed?: number;
}

export type JoinResult = { ok: true; lord: Lord } | { ok: false; reason: string };

export const aiLordId = (seatId: SeatId) => `ai:${seatId}`;

interface AiBrain {
  nextRecruitMs: number;
  nextOffensiveMs: number;
}

type AiTarget = { kind: "army"; id: string; lordId: string } | { kind: "castle"; id: SeatId; lordId: string };

/** Cible d'un assaut du Seigneur : id de régiment, « hero:<id> » ou « castle:<siège> ». */
interface AttackTarget {
  id: string;
  kind: "army" | "hero" | "castle";
  x: number;
  z: number;
}

interface Threat {
  id: string;
  x: number;
  z: number;
}

/** Sortie d'une garnison contre un ennemi qui approche des murs, puis retour au poste (`home`). */
interface GarrisonDuty {
  targetId: string;
  home: Point;
  returning: boolean;
}

/** Frappe armée par un Seigneur, résolue à `hitAtMs`. */
interface PendingStrike {
  kind: StrikeKind;
  startMs: number;
  hitAtMs: number;
  endMs: number;
  heading: number;
  targetId: string;
  resolved: boolean;
}

/** Déplacement scripté du Seigneur : esquive, charge éclair ou bond de l'exécution. */
interface ScriptedMove {
  dx: number;
  dz: number;
  speed: number;
  untilMs: number;
  /** Le Seigneur fait face à sa course (sinon il garde son orientation : pas de côté). */
  face: boolean;
  /** Charge éclair : percute les ennemis à l'arrivée. */
  impact: boolean;
}

/** État de combat d'un Seigneur (non synchronisé : seules la posture et l'endurance le sont). */
interface HeroCombat {
  strike: PendingStrike | null;
  move: ScriptedMove | null;
  comboStep: number;
  comboLanded: boolean;
  comboUntilMs: number;
  guardSinceMs: number;
  stunnedUntilMs: number;
  invulnerableUntilMs: number;
  poseUntilMs: number;
  /** Dernier effort (frappe, esquive, coup paré) : retarde la régénération et coupe l'attaque passive. */
  lastActionMs: number;
  dashReadyAtMs: number;
  executeReadyAtMs: number;
  /** Seigneurs IA : prochaine frappe possible. */
  aiNextStrikeMs: number;
}

interface HeroDamageResult {
  damage: number;
  blocked: boolean;
  parried: boolean;
  dodged: boolean;
}

/**
 * Simulation autoritaire du monde, sans dépendance réseau ni rendu.
 * Exécutée par le serveur Colyseus (source de vérité) ou localement en mode solo.
 */
/** ~3 s d'attente à la vitesse du Seigneur devant des soldats qui barrent la route. */
const HERO_STALL_MAX_M = 24;

export class WorldSim {
  readonly state: WorldSnapshot = { gameTimeMs: 0, timeScale: 1, lords: {}, armies: {}, treaties: {}, castles: {}, heroes: {}, mapEvents: {} };
  private events: WorldEvent[] = [];
  private nextId = 1;
  /** Trajets des régiments (clé : id du régiment) et des Seigneurs (clé : « hero:<id> »). */
  private readonly paths = new Map<string, Point[]>();
  private readonly brains = new Map<string, AiBrain>();
  /** Un nouveau venu n'est pas pris pour cible par les offensives IA pendant ce délai. */
  private readonly protectedUntil = new Map<string, number>();
  /** Direction de marche continue des Seigneurs en vue incarnée. */
  private readonly steering = new Map<string, { dx: number; dz: number; untilMs: number }>();
  /** Mètres de pas perdus contre des soldats, par Seigneur (au-delà de HERO_STALL_MAX_M le point est abandonné). */
  private readonly heroStall = new Map<string, number>();
  private readonly recentDilemmas = new Map<string, string[]>();
  /** Charge en cours des Seigneurs (clé : id du Seigneur) : la cible que leur suite attaque aussi. */
  private readonly charges = new Map<string, string>();
  /** Dernière cible du Seigneur et fin du délai de grâce pendant lequel sa suite la garde en ligne de mire. */
  private readonly focus = new Map<string, { id: string; untilMs: number }>();
  /** Garnisons sorties au-devant d'un ennemi (clé : id du régiment). */
  private readonly duties = new Map<string, GarrisonDuty>();
  /** Dernier recalcul de trajet de chaque régiment de la suite (temps de jeu). */
  private readonly escortRepaths = new Map<string, number>();
  /** Combat d'action des Seigneurs (clé : id du Seigneur). */
  private readonly combat = new Map<string, HeroCombat>();
  /** Régiments étourdis par une parade parfaite : ni frappe ni marche jusqu'à l'échéance. */
  private readonly armyStuns = new Map<string, number>();
  /** Régiments galvanisés par un coup de grâce de leur Seigneur (attaque accrue jusqu'à l'échéance). */
  private readonly inspired = new Map<string, number>();
  private campSites: Point[] | null = null;
  private frozen = false;
  private crownedLordId: string | null = null;
  private random: () => number;
  /** Tirages du Conseil séparés de ceux de l'IA : ajouter un joueur ne change pas le comportement des IA. */
  private councilRandom: () => number;
  /** Choix des coups des Seigneurs IA, séparés eux aussi des décisions stratégiques. */
  private combatRandom: () => number;
  /** Tirages des événements de carte, eux aussi isolés. */
  private mapEventRandom: () => number;
  /** Prochaine apparition d'un événement de carte (temps de jeu). */
  private nextMapEventMs = MAP_EVENT_INTERVAL_MS;
  /** Seigneur IA qui envoie un régiment vers l'événement qui vient d'apparaître ("" si aucun). */
  private mapEventEnvoyId = "";
  /** Fin du malus de duel de chaque château (clé : siège). */
  private readonly duelBonusUntil = new Map<string, number>();
  /** Tirage des reliques, isolé lui aussi. */
  private relicRandom: () => number;
  private suddenDeathAnnounced = false;

  constructor(private readonly options: WorldSimOptions = {}) {
    const seed = options.seed ?? 0x5eed;
    this.random = createRandom(seed);
    this.councilRandom = createRandom(seed ^ 0xc0c0a);
    this.combatRandom = createRandom(seed ^ 0xb10de);
    this.mapEventRandom = createRandom(seed ^ 0xe7e47);
    this.relicRandom = createRandom(seed ^ 0x7e11c);
    for (const seatId of SEAT_IDS) {
      const lord = this.createAiLord(seatId);
      this.state.castles[seatId] = { id: seatId, ownerId: lord.id, hp: CASTLE_MAX_HP, maxHp: CASTLE_MAX_HP, besieged: false };
      this.spawnGarrison(lord.id);
      this.spawnHero(lord);
    }
  }

  /* ------------------------------ Joueurs ------------------------------ */

  addPlayer(playerId: string, house: House): JoinResult {
    if (this.state.lords[playerId]) return { ok: false, reason: "Ce seigneur est déjà sur la carte." };

    const seatId = this.findSeatFor(house.seatId);
    if (!seatId) return { ok: false, reason: "Tous les châteaux sont déjà tenus par des joueurs." };

    const castle = this.state.castles[seatId];
    const previousOwner = castle.ownerId;
    const lord: Lord = {
      id: playerId,
      kind: "player",
      house: { ...house, seatId },
      seatId,
      resources: { ...STARTING_RESOURCES },
      oathbreakerUntilMs: 0,
      frenzyUntilMs: 0,
      starving: false,
      exiled: false,
      campX: 0,
      campZ: 0,
      unrestUntilMs: 0,
      fervorUntilMs: 0,
      councilId: "",
      councilExpiresMs: 0,
      nextCouncilMs: this.state.gameTimeMs + this.councilInterval(),
      swornEnemyId: "",
      swornCastleId: "",
      upgrades: { ...NO_UPGRADES },
      relics: [],
    };
    this.state.lords[playerId] = lord;
    Object.assign(castle, { ownerId: playerId, maxHp: castleMaxHp(0), hp: castleMaxHp(0), besieged: false });
    if (castlesOf(this.state.castles, previousOwner).length === 0) this.removeLord(previousOwner);
    this.spawnArmy(playerId, "infantry");
    this.spawnHero(lord);
    this.protectedUntil.set(playerId, this.state.gameTimeMs + AI_GRACE_MS);

    if (seatId !== house.seatId) {
      this.notice(playerId, "info", `${SEATS[house.seatId].name} est déjà tenu : votre Maison s'installe à ${SEATS[seatId].name}.`);
    }
    this.notice(
      playerId,
      "info",
      `Les Seigneurs rivaux marcheront sur vous dans ${Math.round(AI_GRACE_MS / 60_000)} minutes : levez vos régiments dès maintenant (touches 1, 2, 3).`,
    );
    return { ok: true, lord };
  }

  removePlayer(playerId: string) {
    const lord = this.state.lords[playerId];
    if (!lord || lord.kind !== "player") return;
    const owned = castlesOf(this.state.castles, playerId);
    this.removeLord(playerId);

    // Les châteaux du joueur parti reviennent aux seigneurs IA de ces terres.
    for (const castle of owned) {
      const aiId = aiLordId(castle.id);
      const existing = this.state.lords[aiId];
      const maxHp = castleMaxHp(existing?.upgrades.walls ?? 0);
      Object.assign(castle, { ownerId: aiId, maxHp, hp: maxHp, besieged: false });
      if (!existing) {
        const restored = this.createAiLord(castle.id);
        this.spawnGarrison(aiId);
        this.spawnHero(restored);
      }
    }
  }

  /* ------------------------------ Commandes ------------------------------ */

  handleCommand(lordId: string, command: Command) {
    const lord = this.state.lords[lordId];
    if (!lord || lord.kind !== "player") return;

    switch (command.type) {
      case "recruit":
        return this.recruit(lord, command.unit);
      case "move": {
        const army = this.ownArmy(lord, command.armyId);
        if (army && this.orderMove(army, command.x, command.z)) this.takeManualControl(army);
        return;
      }
      case "siege": {
        const army = this.ownArmy(lord, command.armyId);
        if (army && this.orderSiege(army, command.castleId)) this.takeManualControl(army);
        return;
      }
      case "chase": {
        const army = this.ownArmy(lord, command.armyId);
        if (army && this.orderChase(army, command.targetArmyId)) this.takeManualControl(army);
        return;
      }
      case "setRole": {
        const army = this.ownArmy(lord, command.armyId);
        if (army) this.setRole(lord, army, command.role);
        return;
      }
      case "callEscort":
        return this.callEscort(lord);
      case "dismissEscort":
        return this.dismissEscort(lord);
      case "heroCharge":
        return this.orderHeroCharge(lord, command.targetId);
      case "heroAction":
        return this.heroAction(lord, command.action, command.targetId, command.dx, command.dz);
      case "moveCamp":
        return this.moveCamp(lord, command.armyId);
      case "proposePact":
        return this.proposePact(lord, command.targetId);
      case "respondPact":
        return this.respondPact(lord, command.treatyId, command.accept);
      case "betray":
        return this.betray(lord, command.treatyId);
      case "setTimeScale":
        if (!this.options.allowTimeScale) return this.notice(lord.id, "error", "Accélération du temps désactivée.");
        this.state.timeScale = Math.min(MAX_TIME_SCALE, Math.max(1, Math.round(command.timeScale)));
        return;
      case "heroMove":
        return this.orderHeroMove(lord, command.x, command.z);
      case "heroSteer":
        return this.steerHeroCommand(lord, command.dx, command.dz);
      case "councilChoice":
        return this.resolveCouncil(lord, command.councilId, command.choice);
      case "buyUpgrade":
        return this.buyUpgrade(lord, command.upgrade);
      case "reinforce":
        return this.reinforce(lord, command.armyId);
    }
  }

  /* ------------------------------ Château et reliques ------------------------------ */

  private buyUpgrade(lord: Lord, id: UpgradeId) {
    const castles = castlesOf(this.state.castles, lord.id);
    if (castles.length === 0) return this.notice(lord.id, "error", "Il faut tenir un château pour y bâtir.");
    const level = lord.upgrades[id];
    const cost = upgradeCost(id, level);
    if (!cost) return this.notice(lord.id, "info", `${UPGRADES[id].label} : déjà au niveau maximum.`);
    const missing = findMissingResource(lord.resources, cost);
    if (missing) return this.notice(lord.id, "error", `Il vous manque ${missing} pour ${UPGRADES[id].label} niveau ${level + 1}.`);
    lord.resources = subtractCost(lord.resources, cost);
    lord.upgrades = { ...lord.upgrades, [id]: level + 1 };
    if (id === "walls") for (const castle of castles) this.raiseWalls(castle);
    this.events.push({ type: "upgradeBought", lordId: lord.id, upgrade: id, level: level + 1 });
  }

  /** Les PV max suivent les Remparts du maître des lieux ; un gain de niveau s'ajoute aussitôt aux PV. */
  private raiseWalls(castle: Castle) {
    const maxHp = castleMaxHp(this.wallsOf(castle.ownerId));
    castle.hp = Math.min(maxHp, castle.hp + Math.max(0, maxHp - castle.maxHp));
    castle.maxHp = maxHp;
  }

  private wallsOf(lordId: string) {
    return this.state.lords[lordId]?.upgrades.walls ?? 0;
  }

  private reinforce(lord: Lord, armyId: string) {
    const army = this.ownArmy(lord, armyId);
    if (!army) return;
    if (army.fighting) return this.notice(lord.id, "error", "Impossible d'envoyer des renforts à un régiment au combat.");
    const cost = reinforceCost(army.unit, army.count, lord.upgrades.barracks);
    if (!cost.gold && !cost.food) return this.notice(lord.id, "info", "Ce régiment est déjà au complet.");
    const missing = findMissingResource(lord.resources, cost);
    if (missing) return this.notice(lord.id, "error", `Il vous manque ${missing} pour ces renforts.`);
    lord.resources = subtractCost(lord.resources, cost);
    army.count = UNITS[army.unit].size;
    this.notice(lord.id, "success", `Renforts arrivés : ${UNITS[army.unit].label} au complet (${UNITS[army.unit].size} soldats).`);
  }

  /** Trésor Contesté ou duel aux portes : le Seigneur d'un joueur gagne une relique qu'il n'a pas encore. */
  private grantRelic(lord: Lord, source: RelicSource) {
    if (lord.kind !== "player") return;
    const available = RELIC_IDS.filter((id) => !lord.relics.includes(id));
    if (available.length === 0) return;
    const relic = available[Math.floor(this.relicRandom() * available.length)];
    lord.relics = [...lord.relics, relic];
    this.events.push({ type: "relicFound", lordId: lord.id, relic, source });
  }

  /* ------------------------------ Seigneur incarné ------------------------------ */

  private livingHero(lord: Lord): Hero | null {
    const hero = this.state.heroes[lord.id];
    return hero?.alive ? hero : null;
  }

  private orderHeroMove(lord: Lord, x: number, z: number) {
    const hero = this.livingHero(lord);
    if (!hero) return this.notice(lord.id, "error", "Votre Seigneur est tombé : l'Héritier n'a pas encore pris l'épée.");
    this.heroStall.delete(hero.id);
    const nav = getNavGrid();
    const [tx, tz] = clampToMap(x, z);
    if (!nav.isPassable(tx, tz, this.frozen)) {
      const river = getWorldTerrain().isRiver(tx, tz);
      return this.notice(lord.id, "error", river ? "La rivière n'est franchissable qu'une fois gelée, en plein hiver." : "Votre Seigneur ne sait pas marcher sur l'eau.");
    }
    const path = nav.findPath([hero.x, hero.z], [tx, tz], this.frozen);
    if (!path) return this.notice(lord.id, "error", "Aucun chemin praticable jusque-là.");
    this.steering.delete(hero.id);
    this.charges.delete(hero.id);
    this.paths.set(heroTargetId(hero.id), path);
    hero.targetX = tx;
    hero.targetZ = tz;
    hero.moving = true;
  }

  private steerHeroCommand(lord: Lord, dx: number, dz: number) {
    const hero = this.livingHero(lord);
    if (!hero) return;
    if (dx === 0 && dz === 0) {
      this.steering.delete(hero.id);
      if (!this.paths.has(heroTargetId(hero.id))) hero.moving = false;
      return;
    }
    this.paths.delete(heroTargetId(hero.id));
    // Reprendre la main au clavier interrompt la charge : la suite ne suit plus que les pas du Seigneur.
    this.charges.delete(hero.id);
    this.steering.set(hero.id, { dx, dz, untilMs: this.state.gameTimeMs + HERO_STEER_TIMEOUT_MS * this.state.timeScale });
  }

  /** Le Seigneur fonce sur une cible ; sa suite l'attaquera aussi (voir `runEscorts`). "" annule la charge. */
  private orderHeroCharge(lord: Lord, targetId: string) {
    const hero = this.livingHero(lord);
    if (!hero) return;
    if (targetId === "") {
      if (this.charges.delete(hero.id) && !this.steering.has(hero.id)) this.haltHero(hero);
      return;
    }
    const target = this.attackTarget(lord.id, targetId);
    if (!target) return this.notice(lord.id, "error", "Cette cible n'est pas un ennemi.");
    this.steering.delete(hero.id);
    this.charges.set(hero.id, target.id);
    this.advanceCharge(hero, target, true);
  }

  private haltHero(hero: Hero) {
    this.paths.delete(heroTargetId(hero.id));
    hero.moving = false;
    hero.targetX = hero.x;
    hero.targetZ = hero.z;
  }

  /** Régiment, Seigneur ou château ennemi désigné par son identifiant ; null s'il n'existe plus ou n'est pas hostile. */
  private attackTarget(ownerId: string, id: string): AttackTarget | null {
    if (id.startsWith("castle:")) {
      const castle = this.state.castles[id.slice("castle:".length)];
      if (!castle || !this.areHostile(ownerId, castle.ownerId)) return null;
      return { id, kind: "castle", x: SEATS[castle.id].x, z: SEATS[castle.id].z };
    }
    if (id.startsWith("hero:")) {
      const hero = this.state.heroes[id.slice("hero:".length)];
      if (!hero?.alive || !this.areHostile(ownerId, hero.ownerId)) return null;
      return { id, kind: "hero", x: hero.x, z: hero.z };
    }
    const army = this.state.armies[id];
    if (!army || !this.areHostile(ownerId, army.ownerId)) return null;
    return { id, kind: "army", x: army.x, z: army.z };
  }

  /** Distance au centre de la cible à partir de laquelle le Seigneur est au contact. */
  private chargeReach(target: AttackTarget) {
    return target.kind === "castle" ? CASTLE_RADIUS + HERO_RANGE * 0.7 : HERO_RANGE * 0.7;
  }

  /** Dirige le Seigneur vers sa cible ; le trajet n'est recalculé que si la cible a bougé (ou `force`). */
  private advanceCharge(hero: Hero, target: AttackTarget, force = false) {
    const reach = this.chargeReach(target);
    if (Math.hypot(target.x - hero.x, target.z - hero.z) <= reach) {
      if (hero.moving) this.haltHero(hero);
      return;
    }
    let goal: Point = [target.x, target.z];
    if (target.kind === "castle") {
      const d = Math.hypot(hero.x - target.x, hero.z - target.z) || 1;
      const radius = CASTLE_RADIUS + HERO_RANGE * 0.6;
      goal = [target.x + ((hero.x - target.x) / d) * radius, target.z + ((hero.z - target.z) / d) * radius];
    }
    const dest = getNavGrid().nearestPassable(goal[0], goal[1], this.frozen);
    if (!dest) return this.cancelCharge(hero, "Aucun chemin praticable jusqu'à cette cible.");
    const key = heroTargetId(hero.id);
    const moved = Math.hypot(dest[0] - hero.targetX, dest[1] - hero.targetZ) > CHASE_REPATH_DISTANCE;
    // Un château ne bouge pas : le point d'attaque se recalcule seulement si le Seigneur a cessé d'avancer.
    if (!force && hero.moving && this.paths.has(key) && !moved) return;
    if (!force && target.kind === "castle" && hero.moving) return;
    const path = getNavGrid().findPath([hero.x, hero.z], dest, this.frozen);
    if (!path) return this.cancelCharge(hero, "Aucun chemin praticable jusqu'à cette cible.");
    this.paths.set(key, path);
    hero.targetX = dest[0];
    hero.targetZ = dest[1];
    hero.moving = true;
  }

  private cancelCharge(hero: Hero, reason: string) {
    this.charges.delete(hero.id);
    this.haltHero(hero);
    this.notice(hero.ownerId, "error", reason);
  }

  /** Charges en cours : le Seigneur poursuit sa cible, ou l'abandonne si elle a disparu ou changé de camp. */
  private runCharges() {
    for (const [heroId, targetId] of this.charges) {
      const hero = this.state.heroes[heroId];
      if (!hero?.alive || this.steering.has(heroId)) {
        this.charges.delete(heroId);
        continue;
      }
      const target = this.attackTarget(hero.ownerId, targetId);
      if (!target) {
        this.charges.delete(heroId);
        this.haltHero(hero);
        continue;
      }
      this.advanceCharge(hero, target);
    }
  }

  private spawnHero(lord: Lord) {
    const [x, z, heading] = this.heroSpawnPoint(lord);
    const previous = this.state.heroes[lord.id];
    this.state.heroes[lord.id] = {
      id: lord.id,
      ownerId: lord.id,
      x,
      z,
      heading,
      moving: false,
      targetX: x,
      targetZ: z,
      hp: HERO_MAX_HP,
      maxHp: HERO_MAX_HP,
      fighting: false,
      alive: true,
      respawnAtMs: 0,
      generation: previous?.generation ?? 1,
      engagedId: "",
      stamina: STAMINA_MAX,
      pose: "",
      poseSeq: previous?.poseSeq ?? 0,
      guarding: false,
      dodgeReadyAtMs: 0,
    };
    this.paths.delete(heroTargetId(lord.id));
    this.steering.delete(lord.id);
    this.charges.delete(lord.id);
    this.focus.delete(lord.id);
    this.combat.delete(lord.id);
  }

  /** Devant la porte du château principal, ou au cœur du campement d'exil. */
  private heroSpawnPoint(lord: Lord): [number, number, number] {
    const nav = getNavGrid();
    const anchor = lordAnchor(this.state, lord);
    if (anchor.castleId) {
      const [fx, fz] = seatFacing(anchor.castleId);
      const spot = nav.nearestPassable(anchor.x + fx * HERO_GATE_DISTANCE, anchor.z + fz * HERO_GATE_DISTANCE, false);
      const [x, z] = spot ?? rallyPoint(anchor.castleId, 0);
      return [x, z, Math.atan2(fx, fz)];
    }
    const [x, z] = nav.nearestPassable(anchor.x + 4, anchor.z + 4, false) ?? [anchor.x, anchor.z];
    return [x, z, Math.atan2(-anchor.x, -anchor.z)];
  }

  /** Le Seigneur tombe : son Héritier reprendra l'épée après un temps de deuil. */
  private heroFalls(hero: Hero, killerId: string | null, attackerId = "") {
    const lord = this.state.lords[hero.ownerId];
    if (!lord) return;
    const fallenName = heroDisplayName(lord.house.lord.name, hero.generation);
    Object.assign(hero, {
      generation: hero.generation + 1,
      alive: false,
      hp: 0,
      moving: false,
      fighting: false,
      engagedId: "",
      guarding: false,
      pose: "",
      respawnAtMs: this.state.gameTimeMs + HERO_RESPAWN_MS,
    });
    this.paths.delete(heroTargetId(hero.id));
    this.steering.delete(hero.id);
    this.charges.delete(hero.id);
    this.focus.delete(hero.id);
    this.combat.delete(hero.id);
    // Sans Seigneur à suivre, la suite regagne le château.
    this.dismissEscort(lord, "Le Seigneur est tombé : sa suite regagne le château.");
    this.events.push({
      type: "heroFallen",
      lordId: lord.id,
      killerId,
      fallenName,
      heirName: heroDisplayName(lord.house.lord.name, hero.generation),
      respawnInMs: HERO_RESPAWN_MS,
    });

    if (killerId && killerId !== lord.id) {
      this.swearVendetta(lord, killerId, "hero", "");
      this.avengeVendetta(killerId, "duel", "", (sworn) => sworn.swornEnemyId === lord.id);
      if (attackerId.startsWith("hero:")) this.siegeDuelWon(lord, killerId, hero.x, hero.z);
    }
  }

  private reviveHeroes(now: number) {
    for (const hero of Object.values(this.state.heroes)) {
      if (hero.alive || now < hero.respawnAtMs) continue;
      const lord = this.state.lords[hero.ownerId];
      if (!lord) continue;
      this.spawnHero(lord);
      const where = lord.exiled ? "au campement d'exil" : `devant ${SEATS[capitalOf(this.state, lord)?.id ?? lord.seatId].name}`;
      this.notice(lord.id, "success", `${heroDisplayName(lord.house.lord.name, hero.generation)} relève l'épée de son père ${where}.`);
    }
  }

  /* ------------------------------ Combat d'action ------------------------------ */

  private combatOf(hero: Hero): HeroCombat {
    let state = this.combat.get(hero.id);
    if (!state) {
      state = {
        strike: null,
        move: null,
        comboStep: 0,
        comboLanded: false,
        comboUntilMs: 0,
        guardSinceMs: 0,
        stunnedUntilMs: 0,
        invulnerableUntilMs: 0,
        poseUntilMs: 0,
        lastActionMs: -Infinity,
        dashReadyAtMs: 0,
        executeReadyAtMs: 0,
        aiNextStrikeMs: 0,
      };
      this.combat.set(hero.id, state);
    }
    return state;
  }

  private setPose(hero: Hero, pose: HeroPose, durationMs: number) {
    hero.pose = pose;
    hero.poseSeq++;
    this.combatOf(hero).poseUntilMs = this.state.gameTimeMs + durationMs;
  }

  /** Le Seigneur est déjà engagé dans un mouvement (frappe ou ruée). Une frappe légère peut couper la fin d'une autre. */
  private busy(c: HeroCombat, now: number, comboCancel = false) {
    if (c.move && c.move.untilMs > now) return true;
    const strike = c.strike;
    if (!strike || now >= strike.endMs) return false;
    if (!comboCancel || !strike.resolved || !strike.kind.startsWith("light")) return true;
    return now < strike.startMs + (strike.endMs - strike.startMs) * COMBO_CANCEL_RATIO;
  }

  private heroAction(lord: Lord, action: HeroActionId, targetId: string, dx: number, dz: number) {
    const hero = this.livingHero(lord);
    if (!hero) return;
    const c = this.combatOf(hero);
    const now = this.state.gameTimeMs;
    if (c.stunnedUntilMs > now && action !== "guardEnd") return;
    switch (action) {
      case "guard":
        return this.raiseGuard(hero, c, now);
      case "guardEnd":
        return this.lowerGuard(hero);
      case "dodge":
        return this.dodge(hero, c, now, dx, dz);
      case "light": {
        if (this.busy(c, now, true)) return;
        const step = nextComboStep(c.comboStep, c.comboLanded, now <= c.comboUntilMs);
        this.beginStrike(hero, c, `light${step}`, this.aimHeading(hero, targetId, dx, dz));
        return;
      }
      case "heavy":
        if (this.busy(c, now, true)) return;
        this.beginStrike(hero, c, "heavy", this.aimHeading(hero, targetId, dx, dz));
        return;
      case "execute":
        return this.execute(hero, c, now, targetId);
      case "dash":
        return this.flashCharge(lord, hero, c, now, targetId);
    }
  }

  /** Orientation d'une frappe : vers la cible verrouillée si elle est à portée de lame, sinon la direction visée. */
  private aimHeading(hero: Hero, targetId: string, dx: number, dz: number) {
    const target = targetId ? this.attackTarget(hero.ownerId, targetId) : null;
    if (target && target.kind !== "castle") {
      const reach = STRIKES.heavy.range + (target.kind === "army" ? ARMY_STRIKE_RADIUS : HERO_STRIKE_RADIUS) + 1.5;
      if (Math.hypot(target.x - hero.x, target.z - hero.z) <= reach) return Math.atan2(target.x - hero.x, target.z - hero.z);
    }
    return dx === 0 && dz === 0 ? hero.heading : Math.atan2(dx, dz);
  }

  private beginStrike(hero: Hero, c: HeroCombat, kind: StrikeKind, heading: number, targetId = "") {
    const spec = STRIKES[kind];
    if (hero.stamina < spec.staminaCost) return false;
    const now = this.state.gameTimeMs;
    hero.stamina -= spec.staminaCost;
    hero.heading = heading;
    hero.guarding = false;
    c.lastActionMs = now;
    c.strike = { kind, startMs: now, hitAtMs: now + spec.windupMs, endMs: now + spec.durationMs, heading, targetId, resolved: false };
    this.setPose(hero, kind, spec.durationMs);
    return true;
  }

  private raiseGuard(hero: Hero, c: HeroCombat, now: number) {
    if (hero.guarding) return;
    // La garde coupe l'armé d'une frappe légère, pas celui d'une frappe lourde ni une ruée.
    if (c.move && c.move.untilMs > now) return;
    if (c.strike && !c.strike.resolved) {
      if (!c.strike.kind.startsWith("light")) return;
      c.strike = null;
    }
    hero.guarding = true;
    c.guardSinceMs = now;
    this.setPose(hero, "guard", 0);
  }

  private lowerGuard(hero: Hero) {
    if (!hero.guarding) return;
    hero.guarding = false;
    if (hero.pose === "guard") this.setPose(hero, "", 0);
  }

  /** Esquive : ruée brève dans la direction voulue (en arrière par défaut), invulnérable un instant. */
  private dodge(hero: Hero, c: HeroCombat, now: number, dx: number, dz: number) {
    if (now < hero.dodgeReadyAtMs || hero.stamina < DODGE_COST) return;
    if (c.move && c.move.untilMs > now) return;
    if (dx === 0 && dz === 0) {
      dx = -Math.sin(hero.heading);
      dz = -Math.cos(hero.heading);
    }
    // L'esquive annule une frappe en cours (même armée) : c'est la porte de sortie.
    c.strike = null;
    hero.guarding = false;
    hero.stamina -= DODGE_COST;
    hero.dodgeReadyAtMs = now + DODGE_COOLDOWN_MS;
    c.lastActionMs = now;
    c.invulnerableUntilMs = now + DODGE_INVULNERABLE_MS;
    c.move = { dx, dz, speed: DODGE_DISTANCE / (DODGE_DURATION_MS / 1000), untilMs: now + DODGE_DURATION_MS, face: false, impact: false };
    this.setPose(hero, "dodge", DODGE_DURATION_MS + 120);
  }

  /** Charge éclair : ruée fulgurante vers la cible, impact à l'arrivée, puis la charge continue. */
  private flashCharge(lord: Lord, hero: Hero, c: HeroCombat, now: number, targetId: string) {
    const target = this.attackTarget(lord.id, targetId);
    if (!target) return this.notice(lord.id, "error", "Verrouillez d'abord un ennemi (Tab).");
    const ready = target.kind !== "castle" && now >= c.dashReadyAtMs && hero.stamina >= STRIKES.dash.staminaCost && !this.busy(c, now);
    const plan = ready ? planDash(hero.x, hero.z, target.x, target.z, target.kind === "army" ? DASH_STOP_SHORT : 1.6, DASH_MAX_DISTANCE, DASH_SPEED) : null;
    // Hors d'haleine, en recharge ou déjà au contact : simple charge au pas de course.
    if (!plan || plan.distance < 1.5) return this.orderHeroCharge(lord, targetId);
    hero.stamina -= STRIKES.dash.staminaCost;
    hero.guarding = false;
    c.strike = null;
    c.dashReadyAtMs = now + DASH_COOLDOWN_MS;
    c.lastActionMs = now;
    c.move = { dx: plan.dx, dz: plan.dz, speed: DASH_SPEED, untilMs: now + plan.durationMs, face: true, impact: true };
    hero.heading = Math.atan2(plan.dx, plan.dz);
    this.steering.delete(hero.id);
    this.paths.delete(heroTargetId(hero.id));
    this.charges.set(hero.id, target.id);
    this.setPose(hero, "dash", plan.durationMs + STRIKES.dash.durationMs);
  }

  /** Coup de grâce : bond sur une cible à moins de 25 %, coup critique fatal, soin et troupes galvanisées. */
  private execute(hero: Hero, c: HeroCombat, now: number, targetId: string) {
    if (this.busy(c, now, true) || now < c.executeReadyAtMs) return;
    const target = this.attackTarget(hero.ownerId, targetId);
    if (!target || target.kind === "castle") return this.notice(hero.ownerId, "error", "Coup de grâce : verrouillez un régiment ou un Seigneur ennemi.");
    if (this.vitality(target.id) > EXECUTE_THRESHOLD) return this.notice(hero.ownerId, "error", "La cible n'est pas assez affaiblie (moins de 25 %).");
    const radius = target.kind === "army" ? ARMY_STRIKE_RADIUS : HERO_STRIKE_RADIUS;
    if (Math.hypot(target.x - hero.x, target.z - hero.z) > EXECUTE_RANGE + radius) return this.notice(hero.ownerId, "error", "Trop loin pour le coup de grâce.");
    const spec = STRIKES.execute;
    const leapMs = spec.windupMs - 60;
    const plan = planDash(hero.x, hero.z, target.x, target.z, target.kind === "army" ? 2.2 : 1.4, EXECUTE_RANGE + radius, 1);
    if (plan && plan.distance > 0.2) {
      c.move = { dx: plan.dx, dz: plan.dz, speed: plan.distance / (leapMs / 1000), untilMs: now + leapMs, face: true, impact: false };
    }
    const heading = Math.atan2(target.x - hero.x, target.z - hero.z);
    this.beginStrike(hero, c, "execute", heading, target.id);
    c.invulnerableUntilMs = now + spec.windupMs;
    c.executeReadyAtMs = now + EXECUTE_COOLDOWN_MS;
  }

  /** Fin d'une ruée : la charge éclair percute les ennemis proches, puis la charge reprend depuis le point d'arrivée. */
  private endScriptedMove(hero: Hero, c: HeroCombat) {
    const move = c.move;
    c.move = null;
    if (!move?.impact) return;
    const now = this.state.gameTimeMs;
    const spec = STRIKES.dash;
    c.strike = { kind: "dash", startMs: now, hitAtMs: now, endMs: now + spec.durationMs, heading: hero.heading, targetId: "", resolved: false };
    const chargeId = this.charges.get(hero.id);
    const target = chargeId ? this.attackTarget(hero.ownerId, chargeId) : null;
    if (target) this.advanceCharge(hero, target, true);
    else this.haltHero(hero);
  }

  /** Part de vie restante d'une cible (régiment : effectif / effectif complet). */
  private vitality(id: string) {
    if (id.startsWith("hero:")) {
      const hero = this.state.heroes[id.slice("hero:".length)];
      return hero ? hero.hp / hero.maxHp : 0;
    }
    const army = this.state.armies[id];
    return army ? army.count / UNITS[army.unit].size : 0;
  }

  /** Frappes arrivées à l'impact, fins de posture. Appelé à chaque pas de simulation. */
  private runHeroActions(now: number) {
    for (const [heroId, c] of this.combat) {
      const hero = this.state.heroes[heroId];
      if (!hero?.alive) continue;
      const strike = c.strike;
      if (strike && !strike.resolved && now >= strike.hitAtMs) {
        strike.resolved = true;
        this.resolveStrike(hero, c, strike, now);
      }
      if (c.strike && now >= c.strike.endMs) c.strike = null;
      if (hero.pose !== "" && hero.pose !== "guard" && now >= c.poseUntilMs) {
        hero.pose = hero.guarding ? "guard" : "";
        hero.poseSeq++;
      }
    }
  }

  private resolveStrike(hero: Hero, c: HeroCombat, strike: PendingStrike, now: number) {
    if (strike.kind === "execute") return this.resolveExecute(hero, strike, now);
    const spec = STRIKES[strike.kind];
    const blade = strike.kind.startsWith("light") && hasRelic(this.state.lords[hero.ownerId], "blackIronBlade");
    const multiplier = this.attackMultiplier(hero, now) * (blade ? 1 + BLACK_IRON_COMBO_BONUS : 1);
    const hits: StrikeHit[] = [];

    for (const army of Object.values(this.state.armies)) {
      if (!this.areHostile(hero.ownerId, army.ownerId)) continue;
      if (!inStrikeCone(hero.x, hero.z, strike.heading, army.x, army.z, ARMY_STRIKE_RADIUS, spec)) continue;
      const damage = (spec.soldiers * multiplier) / (spec.breaksGuard ? 1 : UNITS[army.unit].defense);
      army.count -= damage;
      army.fighting = true;
      this.knockBack(army, hero.x, hero.z, spec.knockback);
      hits.push({ id: army.id, x: army.x, z: army.z, damage, crit: spec.crit, blocked: false });
      if (army.count < ARMY_REMOVAL_THRESHOLD) this.destroyArmy(army, hero.ownerId);
    }

    for (const other of Object.values(this.state.heroes)) {
      if (!other.alive || other.id === hero.id || !this.areHostile(hero.ownerId, other.ownerId)) continue;
      if (!inStrikeCone(hero.x, hero.z, strike.heading, other.x, other.z, HERO_STRIKE_RADIUS, spec)) continue;
      const result = this.damageHero(other, spec.heroDamage * multiplier, hero.ownerId, heroTargetId(hero.id), spec.breaksGuard, true);
      if (result.parried || result.dodged) continue;
      if (!result.blocked) {
        this.knockBack(other, hero.x, hero.z, spec.knockback);
        // Une frappe puissante interrompt l'armé adverse.
        const foe = this.combat.get(other.id);
        if (foe?.strike && !foe.strike.resolved && spec.knockback >= 2.5) foe.strike = null;
      }
      if (other.alive) hits.push({ id: heroTargetId(other.id), x: other.x, z: other.z, damage: result.damage, crit: spec.crit, blocked: result.blocked });
      else hits.push({ id: heroTargetId(other.id), x: other.x, z: other.z, damage: result.damage, crit: true, blocked: false });
    }

    if (strike.kind.startsWith("light")) {
      c.comboStep = Number(strike.kind.slice(5));
      c.comboLanded = hits.length > 0;
      c.comboUntilMs = strike.endMs + COMBO_WINDOW_MS;
    }
    if (hits.length > 0) {
      hero.fighting = true;
      hero.engagedId = hits[0].id;
      this.focus.set(hero.id, { id: hits[0].id, untilMs: now + ESCORT_FOCUS_GRACE_MS });
    }
    if (hits.length > 0 || strike.kind === "heavy" || strike.kind === "smash" || strike.kind === "dash") {
      this.events.push({ type: "heroStrike", heroId: hero.id, strike: strike.kind, x: hero.x, z: hero.z, heading: strike.heading, hits });
    }
  }

  private resolveExecute(hero: Hero, strike: PendingStrike, now: number) {
    const target = this.attackTarget(hero.ownerId, strike.targetId);
    if (!target || target.kind === "castle" || Math.hypot(target.x - hero.x, target.z - hero.z) > STRIKES.execute.range + ARMY_STRIKE_RADIUS) return;
    let hit: StrikeHit | null = null;
    if (target.kind === "army") {
      const army = this.state.armies[target.id];
      hit = { id: army.id, x: army.x, z: army.z, damage: army.count, crit: true, blocked: false };
      this.destroyArmy(army, hero.ownerId);
    } else {
      const foe = this.state.heroes[target.id.slice("hero:".length)];
      const result = this.damageHero(foe, foe.hp, hero.ownerId, heroTargetId(hero.id), true, true, true);
      if (result.dodged) return;
      hit = { id: target.id, x: foe.x, z: foe.z, damage: result.damage, crit: true, blocked: false };
    }
    hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp * EXECUTE_HEAL_RATIO);
    for (const army of this.armiesOf(hero.ownerId)) {
      if (Math.hypot(army.x - hero.x, army.z - hero.z) <= EXECUTE_INSPIRE_RADIUS) this.inspired.set(army.id, now + EXECUTE_INSPIRE_MS);
    }
    this.events.push({ type: "heroStrike", heroId: hero.id, strike: "execute", x: hero.x, z: hero.z, heading: strike.heading, hits: [hit] });
  }

  /**
   * Dégâts reçus par un Seigneur : esquive (invulnérable), garde (réduits), parade parfaite (aucun, l'attaquant est
   * étourdi) ou garde brisée par une frappe lourde. `attackerId` : régiment ou « hero:<id> ».
   * `lethal` : coup de grâce, qu'aucune relique n'amortit.
   */
  private damageHero(
    target: Hero,
    damage: number,
    killerId: string,
    attackerId: string,
    breaksGuard: boolean,
    react: boolean,
    lethal = false,
  ): HeroDamageResult {
    const c = this.combatOf(target);
    const now = this.state.gameTimeMs;
    const result: HeroDamageResult = { damage: 0, blocked: false, parried: false, dodged: false };
    if (c.invulnerableUntilMs > now) return { ...result, dodged: true };
    if (!lethal && hasRelic(this.state.lords[target.ownerId], "northCloak")) damage *= 1 - NORTH_CLOAK_DAMAGE_REDUCTION;

    if (target.guarding) {
      if (breaksGuard) {
        target.guarding = false;
        c.stunnedUntilMs = now + GUARD_BREAK_STUN_MS;
        this.setPose(target, "stagger", GUARD_BREAK_STUN_MS);
        react = false;
      } else if (now - c.guardSinceMs <= PERFECT_PARRY_MS) {
        this.stunAttacker(attackerId, now);
        this.setPose(target, "parry", PARRY_POSE_MS);
        this.events.push({ type: "heroParry", heroId: target.id, attackerId, x: target.x, z: target.z, stunMs: PARRY_STUN_MS });
        return { ...result, parried: true };
      } else {
        damage *= 1 - GUARD_DAMAGE_REDUCTION;
        target.stamina = Math.max(0, target.stamina - GUARD_BLOCK_STAMINA);
        c.lastActionMs = now;
        result.blocked = true;
        react = false;
        // À bout de souffle, la garde cède.
        if (target.stamina <= 0) {
          target.guarding = false;
          c.stunnedUntilMs = now + GUARD_BREAK_STUN_MS;
          this.setPose(target, "stagger", GUARD_BREAK_STUN_MS);
        }
      }
    }

    result.damage = damage;
    target.hp -= damage;
    if (react && damage >= 3 && !(c.strike && !c.strike.resolved) && !(c.move && c.move.untilMs > now)) this.setPose(target, "hit", HIT_REACT_MS);
    if (target.hp <= 0) this.heroFalls(target, killerId, attackerId);
    return result;
  }

  private stunAttacker(attackerId: string, now: number) {
    if (attackerId.startsWith("hero:")) {
      const attacker = this.state.heroes[attackerId.slice("hero:".length)];
      if (!attacker?.alive) return;
      const c = this.combatOf(attacker);
      c.stunnedUntilMs = now + PARRY_STUN_MS;
      c.strike = null;
      attacker.guarding = false;
      this.setPose(attacker, "stun", PARRY_STUN_MS);
      return;
    }
    if (this.state.armies[attackerId]) this.armyStuns.set(attackerId, now + PARRY_STUN_MS);
  }

  /** Recul sous l'impact, en glissant le long des obstacles (eau, remparts). */
  private knockBack(mover: Mover, fromX: number, fromZ: number, distance: number) {
    if (distance <= 0) return;
    const dx = mover.x - fromX;
    const dz = mover.z - fromZ;
    const length = Math.hypot(dx, dz);
    if (length < 1e-3) return;
    const result = steerHero(mover.x, mover.z, dx / length, dz / length, distance, this.frozen);
    mover.x = result.x;
    mover.z = result.z;
  }

  /** Seigneur IA au contact : coups télégraphiés (fauche, parfois un écrasement qui brise la garde). */
  private aiStrike(hero: Hero, foe: Hero, now: number) {
    const c = this.combatOf(hero);
    if (now < c.aiNextStrikeMs || c.stunnedUntilMs > now || this.busy(c, now)) return;
    if (Math.hypot(foe.x - hero.x, foe.z - hero.z) > STRIKES.brute.range + 0.5) return;
    const kind: StrikeKind = this.combatRandom() < 0.3 ? "smash" : "brute";
    this.beginStrike(hero, c, kind, Math.atan2(foe.x - hero.x, foe.z - hero.z));
    c.aiNextStrikeMs = now + STRIKES[kind].durationMs + 700;
  }

  /* ------------------------------ Conseil Restreint ------------------------------ */

  private councilInterval() {
    return COUNCIL_MIN_INTERVAL_MS + this.councilRandom() * (COUNCIL_MAX_INTERVAL_MS - COUNCIL_MIN_INTERVAL_MS);
  }

  private runCouncil(lord: Lord, now: number) {
    if (lord.kind !== "player") return;
    if (lord.councilId) {
      if (now < lord.councilExpiresMs) return;
      lord.councilId = "";
      lord.nextCouncilMs = now + this.councilInterval();
      this.notice(lord.id, "info", "Faute de décision, le Conseil Restreint s'est dispersé.");
      return;
    }
    if (now < lord.nextCouncilMs) return;
    const dilemma = this.pickDilemma(lord);
    lord.councilId = dilemma.id;
    lord.councilExpiresMs = now + COUNCIL_TTL_MS;
    const recent = [...(this.recentDilemmas.get(lord.id) ?? []), dilemma.id].slice(-COUNCIL_MEMORY);
    this.recentDilemmas.set(lord.id, recent);
  }

  /** Les dilemmes liés aux traits du Seigneur reviennent plus souvent. */
  private pickDilemma(lord: Lord): CouncilDilemma {
    const recent = this.recentDilemmas.get(lord.id) ?? [];
    const pool = COUNCIL_DILEMMAS.filter((d) => !recent.includes(d.id));
    const weights = pool.map((d) => 1 + 2 * d.traits.filter((t) => lord.house.lord.traits.includes(t)).length);
    let roll = this.councilRandom() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  private resolveCouncil(lord: Lord, councilId: string, choiceIndex: 0 | 1) {
    if (!lord.councilId || lord.councilId !== councilId) return;
    const dilemma = getDilemma(councilId);
    if (!dilemma) return;
    const choice = dilemma.choices[choiceIndex];
    const effect = resolveChoiceEffect(choice, lord.house);
    const missing = findMissingResource(lord.resources, councilCost(effect));
    if (missing) return this.notice(lord.id, "error", `Il vous manque ${missing} pour trancher ainsi.`);

    const now = this.state.gameTimeMs;
    const resources = { ...lord.resources };
    for (const id of RESOURCE_IDS) resources[id] = Math.max(0, resources[id] + (effect.resources?.[id] ?? 0));
    lord.resources = resources;
    if (effect.unrestMs) lord.unrestUntilMs = Math.max(now, lord.unrestUntilMs) + effect.unrestMs;
    if (effect.fervorMs) lord.fervorUntilMs = Math.max(now, lord.fervorUntilMs) + effect.fervorMs;
    let recruitNote = "";
    if (effect.recruit) {
      if (this.armiesOf(lord.id).length < MAX_ARMIES_PER_LORD) {
        this.spawnArmy(lord.id, effect.recruit);
      } else {
        recruitNote = " Votre ost est complet : la compagnie repart.";
      }
    }
    lord.councilId = "";
    lord.nextCouncilMs = now + this.councilInterval();
    this.notice(lord.id, "success", `Le Conseil Restreint a tranché : « ${choice.label} ».${recruitNote}`);
  }

  private ownArmy(lord: Lord, armyId: string) {
    const army = this.state.armies[armyId];
    return army && army.ownerId === lord.id ? army : null;
  }

  /* ------------------------------ Suite du Seigneur et garnison ------------------------------ */

  /** La suite du Seigneur, dans un ordre stable (c'est lui qui attribue les emplacements). */
  private escortsOf(lordId: string) {
    return this.armiesOf(lordId)
      .filter((a) => a.role === "escort")
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  }

  /** Un ordre direct du joueur reprend le régiment en main : il quitte la suite et ne sort plus de lui-même. */
  private takeManualControl(army: Army) {
    this.duties.delete(army.id);
    this.escortRepaths.delete(army.id);
    if (army.role !== "escort") return;
    army.role = "garrison";
    this.notice(army.ownerId, "info", `${UNITS[army.unit].label} : le régiment quitte la suite du Seigneur et obéit à vos ordres.`);
  }

  private setRole(lord: Lord, army: Army, role: ArmyRole) {
    if (role === "garrison") return this.sendToPost(lord, army);
    if (army.role === "escort") return;
    if (!this.livingHero(lord)) return this.notice(lord.id, "error", "Votre Seigneur est tombé : nul ne peut le suivre pour l'instant.");
    const max = maxEscortArmies(lord);
    if (this.escortsOf(lord.id).length >= max) {
      return this.notice(lord.id, "error", `La suite du Seigneur est au complet (${max} régiments) : renvoyez-en un au château d'abord.`);
    }
    this.enlist(army);
    this.notice(lord.id, "success", `${UNITS[army.unit].label} : le régiment suit désormais le Seigneur.`);
  }

  private enlist(army: Army) {
    army.role = "escort";
    army.siegeTargetId = "";
    army.chaseTargetId = "";
    army.besieging = false;
    this.duties.delete(army.id);
    this.escortRepaths.delete(army.id);
  }

  /** Le régiment redevient garde du château et marche jusqu'à un poste libre devant la porte. */
  private sendToPost(lord: Lord, army: Army) {
    army.role = "garrison";
    army.siegeTargetId = "";
    army.chaseTargetId = "";
    army.besieging = false;
    this.duties.delete(army.id);
    this.escortRepaths.delete(army.id);
    const post = this.freePost(lord, army);
    if (!post || !this.travel(army, post, true)) this.stop(army);
  }

  /** Premier poste libre devant la porte (les premiers rangs d'abord, comme au recrutement). */
  private freePost(lord: Lord, army: Army): Point | null {
    const nav = getNavGrid();
    const others = this.armiesOf(lord.id).filter((a) => a.id !== army.id);
    for (const [x, z] of this.spawnSlots(lord).slots) {
      if (!nav.isPassable(x, z, this.frozen)) continue;
      if (others.some((a) => Math.hypot(a.x - x, a.z - z) < 5 || Math.hypot(a.targetX - x, a.targetZ - z) < 5)) continue;
      return [x, z];
    }
    return null;
  }

  /** Touche G : les régiments proches (dans la limite de la suite) rejoignent le Seigneur. */
  private callEscort(lord: Lord) {
    const hero = this.livingHero(lord);
    if (!hero) return this.notice(lord.id, "error", "Votre Seigneur est tombé : nul ne peut le suivre pour l'instant.");
    const max = maxEscortArmies(lord);
    const room = max - this.escortsOf(lord.id).length;
    if (room <= 0) return this.notice(lord.id, "info", `La suite du Seigneur est déjà au complet (${max} régiments).`);
    const near = this.armiesOf(lord.id)
      .filter((a) => a.role !== "escort" && Math.hypot(a.x - hero.x, a.z - hero.z) <= ESCORT_CALL_RADIUS)
      .sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z));
    if (near.length === 0) return this.notice(lord.id, "error", `Aucun régiment à moins de ${ESCORT_CALL_RADIUS} pas du Seigneur.`);
    const called = near.slice(0, room);
    for (const army of called) this.enlist(army);
    this.notice(lord.id, "success", called.length === 1 ? "Un régiment rejoint la suite du Seigneur." : `${called.length} régiments rejoignent la suite du Seigneur.`);
  }

  /** La suite entière retourne défendre le château. */
  private dismissEscort(lord: Lord, message?: string) {
    const escorts = this.escortsOf(lord.id);
    if (escorts.length === 0) {
      if (!message) this.notice(lord.id, "info", "Aucun régiment n'accompagne le Seigneur.");
      return;
    }
    for (const army of escorts) this.sendToPost(lord, army);
    this.notice(lord.id, "info", message ?? (escorts.length === 1 ? "Le régiment regagne le château." : `${escorts.length} régiments regagnent le château.`));
  }

  /**
   * Chaque tick : la suite imite le Seigneur. S'il attaque (charge, mêlée, assaut d'un château), tous ses régiments
   * attaquent la même cible ; sinon ils se tiennent en formation derrière lui.
   */
  private runEscorts(now: number) {
    for (const lord of Object.values(this.state.lords)) {
      if (lord.kind !== "player") continue;
      const escorts = this.escortsOf(lord.id);
      if (escorts.length === 0) continue;
      const hero = this.livingHero(lord);
      if (!hero) {
        this.dismissEscort(lord, "Sans Seigneur à suivre, la suite regagne le château.");
        continue;
      }
      const target = this.escortTarget(hero, now);
      escorts.forEach((army, index) => {
        if (target) return this.joinAssault(army, target);
        // Cible tombée ou Seigneur reparti : fin de la mission, retour en formation.
        if (army.chaseTargetId || army.siegeTargetId) {
          army.chaseTargetId = "";
          army.siegeTargetId = "";
          army.besieging = false;
          this.stop(army);
        }
        this.followHero(army, index, hero, now);
      });
    }
  }

  /** Cible que le Seigneur attaque (charge, sinon dernier coup porté ou reçu), gardée quelques secondes après la dernière frappe. */
  private escortTarget(hero: Hero, now: number): AttackTarget | null {
    const wanted = this.charges.get(hero.id) ?? hero.engagedId;
    const current = wanted ? this.attackTarget(hero.ownerId, wanted) : null;
    if (current) {
      this.focus.set(hero.id, { id: current.id, untilMs: now + ESCORT_FOCUS_GRACE_MS });
      return current;
    }
    const last = this.focus.get(hero.id);
    const remembered = last && last.untilMs > now ? this.attackTarget(hero.ownerId, last.id) : null;
    if (!remembered) this.focus.delete(hero.id);
    return remembered;
  }

  private joinAssault(army: Army, target: AttackTarget) {
    if (target.kind === "castle") {
      const castleId = target.id.slice("castle:".length) as SeatId;
      if (army.siegeTargetId !== castleId) this.orderSiege(army, castleId, true);
    } else if (army.chaseTargetId !== target.id) {
      this.orderChase(army, target.id, true);
    }
  }

  /** Formation derrière et autour du Seigneur, trajets A* recalculés avec parcimonie. */
  private followHero(army: Army, index: number, hero: Hero, now: number) {
    const [lateral, back] = ESCORT_SLOTS[index % ESCORT_SLOTS.length];
    const forwardX = Math.sin(hero.heading);
    const forwardZ = Math.cos(hero.heading);
    const nav = getNavGrid();
    // Terrain étroit (berge, rivière) : la formation se resserre plutôt que de longer l'eau.
    let dest: Point | null = null;
    for (const tightness of [1, 0.5]) {
      const [wx, wz] = clampToMap(
        hero.x - forwardX * back * tightness + forwardZ * lateral * tightness,
        hero.z - forwardZ * back * tightness - forwardX * lateral * tightness,
      );
      const spot = nav.nearestPassable(wx, wz, this.frozen);
      if (spot && this.hasClearance(spot)) {
        dest = spot;
        break;
      }
    }
    dest ??= nav.nearestPassable(hero.x, hero.z, this.frozen);
    if (!dest) return;

    const distance = Math.hypot(dest[0] - army.x, dest[1] - army.z);
    const drift = Math.hypot(dest[0] - army.targetX, dest[1] - army.targetZ);
    const needsMove = army.moving ? drift > ESCORT_REPATH_DISTANCE : distance > ESCORT_REST_DISTANCE;
    if (needsMove) {
      if (now - (this.escortRepaths.get(army.id) ?? -Infinity) < ESCORT_REPATH_INTERVAL_MS) return;
      this.escortRepaths.set(army.id, now);
      this.travel(army, dest, true);
    } else if (!army.moving && !army.fighting) {
      army.heading = hero.heading;
    }
  }

  /** Terre ferme sur 5 m à la ronde : un régiment peut s'y tenir sans mordre sur l'eau. */
  private hasClearance([x, z]: Point, margin = 5) {
    const nav = getNavGrid();
    for (let k = 0; k < 8; k++) {
      const angle = (k / 8) * Math.PI * 2;
      if (!nav.isPassable(x + Math.cos(angle) * margin, z + Math.sin(angle) * margin, this.frozen)) return false;
    }
    return true;
  }

  /**
   * Les ennemis (régiments et Seigneurs) à moins de `radius` de `anchor` qui menacent vraiment : ils attaquent, assiègent,
   * poursuivent, ou marchent vers les murs. Un régiment immobile à son poste (le point de ralliement d'un château voisin
   * peut être à 80 m) n'est pas une menace : sans cela, la garnison de Port-Aurore partait se faire tuer chez Brisemer.
   */
  private threatsNear(lordId: string, anchor: { x: number; z: number }, radius: number): Threat[] {
    const threats: Threat[] = [];
    const approaching = (m: { x: number; z: number; moving: boolean; targetX: number; targetZ: number }, distance: number) => {
      if (!m.moving) return false;
      const destination = Math.hypot(m.targetX - anchor.x, m.targetZ - anchor.z);
      return destination < distance && destination <= radius * GARRISON_APPROACH_RATIO;
    };
    for (const army of Object.values(this.state.armies)) {
      if (!this.areHostile(lordId, army.ownerId)) continue;
      const distance = Math.hypot(army.x - anchor.x, army.z - anchor.z);
      if (distance > radius) continue;
      if (army.fighting || army.besieging || army.siegeTargetId || army.chaseTargetId || approaching(army, distance)) threats.push(army);
    }
    for (const hero of Object.values(this.state.heroes)) {
      if (!hero.alive || !this.areHostile(lordId, hero.ownerId)) continue;
      const distance = Math.hypot(hero.x - anchor.x, hero.z - anchor.z);
      if (distance > radius) continue;
      if (hero.fighting || approaching(hero, distance)) threats.push({ id: heroTargetId(hero.id), x: hero.x, z: hero.z });
    }
    return threats;
  }

  /**
   * Les gardes du château restent à leur poste : ils ne sortent que pour un ennemi qui s'approche des murs,
   * ne le poursuivent pas au-delà de `GARRISON_LEASH_RADIUS`, puis regagnent leur poste.
   */
  private runGarrisons() {
    for (const lord of Object.values(this.state.lords)) {
      if (lord.kind !== "player") continue;
      const guards = this.armiesOf(lord.id).filter((a) => a.role === "garrison");
      if (guards.length === 0) continue;
      const anchor = lordAnchor(this.state, lord);
      let threats: Threat[] | null = null;

      for (const army of guards) {
        const duty = this.duties.get(army.id);
        if (duty && !duty.returning) {
          const target = this.chasable(duty.targetId);
          const holds =
            !!target &&
            army.chaseTargetId === duty.targetId &&
            this.areHostile(lord.id, target.ownerId) &&
            Math.hypot(target.x - anchor.x, target.z - anchor.z) <= GARRISON_LEASH_RADIUS;
          if (holds) continue;
          // Menace écartée ou trop loin : retour au poste.
          if (army.chaseTargetId === duty.targetId) army.chaseTargetId = "";
          duty.returning = true;
          if (!this.travel(army, duty.home, true)) {
            this.stop(army);
            this.duties.delete(army.id);
          }
          continue;
        }
        if (duty?.returning && !army.moving) {
          this.duties.delete(army.id);
          continue;
        }
        // Au repos ou de retour au poste (pas un ordre de marche du joueur) : une menace aux portes ?
        if (army.siegeTargetId || army.chaseTargetId || (!duty && army.moving)) continue;
        if (Math.hypot(army.x - anchor.x, army.z - anchor.z) > GARRISON_LEASH_RADIUS) continue;
        threats ??= this.threatsNear(lord.id, anchor, GARRISON_ENGAGE_RADIUS);
        let nearest: Threat | null = null;
        for (const threat of threats) {
          if (!nearest || Math.hypot(threat.x - army.x, threat.z - army.z) < Math.hypot(nearest.x - army.x, nearest.z - army.z)) nearest = threat;
        }
        if (!nearest) continue;
        this.duties.set(army.id, { targetId: nearest.id, home: duty?.home ?? [army.x, army.z], returning: false });
        this.orderChase(army, nearest.id, true);
      }
    }
  }

  private recruit(lord: Lord, unit: UnitType, silent = false) {
    if (this.armiesOf(lord.id).length >= MAX_ARMIES_PER_LORD) {
      if (!silent) this.notice(lord.id, "error", `Votre ost est complet (${MAX_ARMIES_PER_LORD} régiments).`);
      return false;
    }
    const cost = getUnitCost(unit, lord.house, { oathbreaker: this.isOathbreaker(lord) });
    const missing = findMissingResource(lord.resources, cost);
    if (missing) {
      if (!silent) this.notice(lord.id, "error", `Il vous manque ${missing} pour lever ce régiment.`);
      return false;
    }
    lord.resources = subtractCost(lord.resources, cost);
    this.spawnArmy(lord.id, unit);
    if (!silent) {
      const where = lord.exiled ? "au campement d'exil" : `à ${SEATS[capitalOf(this.state, lord)?.id ?? lord.seatId].name}`;
      this.notice(lord.id, "success", `Régiment levé ${where} : ${UNITS[unit].label}.`);
    }
    return true;
  }

  /** Ordre de marche : refusé vers l'eau, contourne lacs et rivières non gelées. */
  private orderMove(army: Army, x: number, z: number, silent = false) {
    const nav = getNavGrid();
    const [tx, tz] = clampToMap(x, z);
    if (!nav.isPassable(tx, tz, this.frozen)) {
      if (!silent) {
        const river = getWorldTerrain().isRiver(tx, tz);
        this.notice(army.ownerId, "error", river ? "La rivière n'est franchissable qu'une fois gelée, en plein hiver." : "Vos soldats ne savent pas marcher sur l'eau.");
      }
      return false;
    }
    army.siegeTargetId = "";
    army.chaseTargetId = "";
    army.besieging = false;
    return this.travel(army, [tx, tz], silent);
  }

  private orderSiege(army: Army, castleId: SeatId, silent = false) {
    const castle = this.state.castles[castleId];
    if (!castle) return false;
    if (!this.areHostile(army.ownerId, castle.ownerId)) {
      if (!silent) this.notice(army.ownerId, "info", `${SEATS[castleId].name} n'est pas un château ennemi.`);
      return false;
    }
    army.siegeTargetId = castleId;
    army.chaseTargetId = "";
    const approach = this.siegeApproach(army, castleId);
    if (!approach) return false;
    if (Math.hypot(army.x - SEATS[castleId].x, army.z - SEATS[castleId].z) <= siegeRange(army.unit)) {
      this.stop(army);
      return true;
    }
    return this.travel(army, approach, silent);
  }

  /** Cible poursuivable : un régiment, ou le Seigneur d'un joueur (« hero:<id> »). */
  private chasable(id: string): { x: number; z: number; ownerId: string } | null {
    const army = this.state.armies[id];
    if (army) return army;
    const hero = id.startsWith("hero:") ? this.state.heroes[id.slice("hero:".length)] : undefined;
    return hero?.alive ? hero : null;
  }

  private orderChase(army: Army, targetArmyId: string, silent = false) {
    const target = this.chasable(targetArmyId);
    if (!target || targetArmyId === army.id) return false;
    army.chaseTargetId = targetArmyId;
    army.siegeTargetId = "";
    army.besieging = false;
    const dest = getNavGrid().nearestPassable(target.x, target.z, this.frozen);
    return dest ? this.travel(army, dest, silent) : false;
  }

  private travel(army: Army, dest: Point, silent: boolean) {
    const path = getNavGrid().findPath([army.x, army.z], dest, this.frozen);
    if (!path) {
      if (!silent) this.notice(army.ownerId, "error", "Aucun chemin praticable jusque-là.");
      return false;
    }
    this.paths.set(army.id, path);
    army.targetX = dest[0];
    army.targetZ = dest[1];
    army.moving = true;
    return true;
  }

  private stop(army: Army) {
    this.paths.delete(army.id);
    army.moving = false;
    army.targetX = army.x;
    army.targetZ = army.z;
  }

  /** Point d'attaque au pied des remparts, du côté d'où vient le régiment. */
  private siegeApproach(army: Army, castleId: SeatId): Point | null {
    const seat = SEATS[castleId];
    const d = Math.hypot(army.x - seat.x, army.z - seat.z) || 1;
    const radius = CASTLE_RADIUS + UNITS[army.unit].range * 0.6;
    const x = seat.x + ((army.x - seat.x) / d) * radius;
    const z = seat.z + ((army.z - seat.z) / d) * radius;
    return getNavGrid().nearestPassable(x, z, this.frozen);
  }

  private moveCamp(lord: Lord, armyId: string) {
    const army = this.ownArmy(lord, armyId);
    if (!lord.exiled || !army) return;
    if (army.moving) return this.notice(lord.id, "error", "Le régiment doit être à l'arrêt pour dresser le campement.");
    lord.campX = army.x;
    lord.campZ = army.z;
    this.notice(lord.id, "success", "Le campement d'exil est levé et dressé auprès de votre régiment.");
  }

  private proposePact(lord: Lord, targetId: string) {
    const target = this.state.lords[targetId];
    if (!target || target.id === lord.id) return;

    const existing = findTreatyBetween(this.state.treaties, lord.id, target.id);
    if (existing) {
      const message = existing.status === "active" ? "Vous êtes déjà liés par le sang." : "Une proposition est déjà en cours.";
      return this.notice(lord.id, "info", message);
    }
    const cost = pactInfluenceCost(lord.house);
    if (lord.resources.influence < cost) {
      return this.notice(lord.id, "error", `Il faut ${cost} Influence pour proposer un Pacte de Sang.`);
    }
    lord.resources = { ...lord.resources, influence: lord.resources.influence - cost };

    if (target.kind === "ai") {
      if (this.isOathbreaker(lord)) {
        this.events.push({ type: "pactRefused", proposerId: lord.id, targetId: target.id, reason: "refuse de pactiser avec un Parjure" });
        return;
      }
      this.createTreaty(lord.id, target.id, "active");
      this.events.push({ type: "pactFormed", a: lord.id, b: target.id });
      this.dropOrdersAgainst(lord.id, target.id);
      return;
    }

    const treaty = this.createTreaty(lord.id, target.id, "pending");
    this.events.push({ type: "pactProposed", treatyId: treaty.id, proposerId: lord.id, targetId: target.id });
  }

  private respondPact(lord: Lord, treatyId: string, accept: boolean) {
    const treaty = this.state.treaties[treatyId];
    if (!treaty || treaty.status !== "pending" || treaty.targetId !== lord.id) return;

    if (accept) {
      treaty.status = "active";
      treaty.sinceMs = this.state.gameTimeMs;
      this.events.push({ type: "pactFormed", a: treaty.proposerId, b: treaty.targetId });
      this.dropOrdersAgainst(treaty.proposerId, treaty.targetId);
    } else {
      delete this.state.treaties[treatyId];
      this.events.push({ type: "pactRefused", proposerId: treaty.proposerId, targetId: lord.id, reason: "a rejeté votre Pacte de Sang" });
    }
  }

  private betray(lord: Lord, treatyId: string) {
    const treaty = this.state.treaties[treatyId];
    if (!treaty || treaty.status !== "active") return;
    if (treaty.proposerId !== lord.id && treaty.targetId !== lord.id) return;

    delete this.state.treaties[treatyId];
    const now = this.state.gameTimeMs;
    lord.frenzyUntilMs = now + BETRAYAL_FRENZY_MS;
    lord.oathbreakerUntilMs = now + OATHBREAKER_MS;
    this.events.push({ type: "betrayal", betrayerId: lord.id, victimId: treatyPartner(treaty, lord.id) });
  }

  /** Deux nouveaux alliés cessent sièges et poursuites l'un contre l'autre. */
  private dropOrdersAgainst(a: string, b: string) {
    for (const army of Object.values(this.state.armies)) {
      if (army.ownerId !== a && army.ownerId !== b) continue;
      const enemy = army.ownerId === a ? b : a;
      const siegeOwner = army.siegeTargetId ? this.state.castles[army.siegeTargetId]?.ownerId : null;
      const chaseOwner = army.chaseTargetId ? this.chasable(army.chaseTargetId)?.ownerId : null;
      if (siegeOwner === enemy || chaseOwner === enemy) {
        army.siegeTargetId = "";
        army.chaseTargetId = "";
        army.besieging = false;
        this.stop(army);
      }
    }
  }

  /* ------------------------------ Simulation ------------------------------ */

  /** Avance le monde de `realDeltaMs` millisecondes réelles (multipliées par timeScale). */
  step(realDeltaMs: number) {
    const end = this.state.gameTimeMs + realDeltaMs * this.state.timeScale;
    let cursor = this.state.gameTimeMs;

    // Déplacements découpés aux frontières de tick : le combat voit des positions cohérentes même à ×60.
    for (;;) {
      const nextTick = (Math.floor(cursor / TICK_MS) + 1) * TICK_MS;
      if (nextTick > end) break;
      this.moveArmies(nextTick - cursor);
      this.moveHeroes(nextTick - cursor);
      cursor = nextTick;
      this.state.gameTimeMs = cursor;
      this.runHeroActions(cursor);
      this.tick(cursor);
    }
    this.moveArmies(end - cursor);
    this.moveHeroes(end - cursor);
    this.state.gameTimeMs = end;
    this.runHeroActions(end);
  }

  drainEvents(): WorldEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  snapshot(): WorldSnapshot {
    return structuredClone(this.state);
  }

  private moveArmies(dtMs: number) {
    if (dtMs <= 0) return;
    const now = this.state.gameTimeMs;
    for (const army of Object.values(this.state.armies)) {
      if (!army.moving) continue;
      if ((this.armyStuns.get(army.id) ?? 0) > now) continue;
      // Un régiment en mission marque l'arrêt tant qu'il est aux prises avec l'ennemi.
      if (army.fighting && (army.siegeTargetId || army.chaseTargetId)) continue;

      const path = this.paths.get(army.id) ?? [[army.targetX, army.targetZ] as Point];
      let speed = UNITS[army.unit].speed * armySpeedMultiplier(this.state.lords[army.ownerId]?.house);
      // La suite presse le pas quand elle s'est laissé distancer, pour ne pas perdre son Seigneur.
      if (army.role === "escort" && !army.chaseTargetId && !army.siegeTargetId) {
        if (Math.hypot(army.targetX - army.x, army.targetZ - army.z) > ESCORT_CATCHUP_DISTANCE) speed *= ESCORT_CATCHUP_SPEED;
      }
      this.followPath(army, path, (speed * dtMs) / 1000);
      if (path.length === 0) {
        this.paths.delete(army.id);
        army.moving = false;
      } else {
        this.paths.set(army.id, path);
      }
    }
  }

  /**
   * Marche ordonnée du Seigneur : même glissement que la vue incarnée,
   * pour ne pas traverser un sapin ou un régiment entre deux points de passage.
   */
  private followHeroPath(hero: Hero, path: Point[], budget: number, discs: ReturnType<typeof soldierDiscs>) {
    let detours = 0;
    while (budget > 1e-3 && path.length > 0) {
      const [wx, wz] = path[0];
      const dx = wx - hero.x;
      const dz = wz - hero.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.4) {
        path.shift();
        continue;
      }
      hero.heading = Math.atan2(dx, dz);
      const step = Math.min(budget, distance);
      // Un reste de pas (arrondis) ne dit rien d'un blocage : on le garde pour le prochain tick.
      if (step < 0.02) break;
      let result = steerHero(hero.x, hero.z, dx / distance, dz / distance, step, this.frozen, discs);
      let advanced = Math.hypot(result.x - hero.x, result.z - hero.z);
      // Un tronc ou un régiment barre la ligne : on cherche un passage entre les arbres, puis on tente un pas de côté,
      // avant d'abandonner le point. Le trajet de la grille de navigation ignore les sapins.
      // Sans les soldats, le pas aurait-il abouti ? Alors ce sont eux qui bloquent : on attend, on ne contourne pas un arbre.
      let terrainBlocked = false;
      if (advanced < step * 0.25) {
        const bare = steerHero(hero.x, hero.z, dx / distance, dz / distance, step, this.frozen, []);
        terrainBlocked = Math.hypot(bare.x - hero.x, bare.z - hero.z) < step * 0.25;
      }
      if (terrainBlocked && detours < 2) {
        detours++;
        const detour = findHeroDetour([hero.x, hero.z], [wx, wz], this.frozen);
        if (detour && detour.length > 0) {
          path.unshift(...detour);
          continue;
        }
      }
      // Le pas de côté ne sert qu'à contourner des soldats : contre le terrain il ferait osciller le Seigneur sur place.
      if (advanced < step * 0.25 && !terrainBlocked) {
        const aim = Math.atan2(dx, dz);
        for (const sign of [1, -1]) {
          const side = aim + sign * 1.15;
          const around = steerHero(hero.x, hero.z, Math.sin(side), Math.cos(side), step, this.frozen, discs);
          const gained = Math.hypot(around.x - hero.x, around.z - hero.z);
          if (gained > advanced) {
            result = around;
            advanced = gained;
          }
          if (advanced >= step * 0.25) break;
        }
      }
      if (advanced < Math.min(0.05, step * 0.25)) {
        // Des soldats barrent le passage : ils bougent, on attend un peu (3 s) au lieu d'abandonner le point.
        const stalled = this.heroStall.get(hero.id) ?? 0;
        const crowded = discs.some((d) => Math.hypot(d.x - hero.x, d.z - hero.z) < d.radius + 2.5);
        if (crowded && stalled < HERO_STALL_MAX_M) {
          this.heroStall.set(hero.id, stalled + budget);
          return;
        }
        path.shift();
        continue;
      }
      this.heroStall.delete(hero.id);
      hero.x = result.x;
      hero.z = result.z;
      hero.targetX = result.x;
      hero.targetZ = result.z;
      budget -= advanced;
    }
  }

  /** Avance le long des points de passage (consommés au fur et à mesure). */
  private followPath(mover: Mover, path: Point[], budget: number) {
    while (budget > 0 && path.length > 0) {
      const [wx, wz] = path[0];
      const dx = wx - mover.x;
      const dz = wz - mover.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 1e-6) mover.heading = Math.atan2(dx, dz);
      if (distance <= budget) {
        mover.x = wx;
        mover.z = wz;
        budget -= distance;
        path.shift();
      } else {
        mover.x += (dx / distance) * budget;
        mover.z += (dz / distance) * budget;
        budget = 0;
      }
    }
  }

  private moveHeroes(dtMs: number) {
    if (dtMs <= 0) return;
    const now = this.state.gameTimeMs;
    const armies = Object.values(this.state.armies);
    for (const hero of Object.values(this.state.heroes)) {
      const discs = soldierDiscs(armies, hero.ownerId);
      if (!hero.alive) continue;
      const c = this.combat.get(hero.id);
      if (c && now - c.lastActionMs >= STAMINA_REGEN_DELAY_MS && !hero.guarding) {
        hero.stamina = Math.min(STAMINA_MAX, hero.stamina + (STAMINA_REGEN_PER_S * dtMs) / 1000);
      }

      // Ruée scriptée (esquive, charge éclair, bond) : prioritaire sur la marche.
      const move = c?.move;
      if (c && move) {
        const dt = Math.min(dtMs, move.untilMs - now);
        if (dt > 0) {
          const result = steerHero(hero.x, hero.z, move.dx, move.dz, (move.speed * dt) / 1000, this.frozen, discs);
          Object.assign(hero, { x: result.x, z: result.z, targetX: result.x, targetZ: result.z, moving: true });
          if (move.face) hero.heading = Math.atan2(move.dx, move.dz);
        }
        if (now + dtMs >= move.untilMs) this.endScriptedMove(hero, c);
        continue;
      }

      let factor = 1;
      if (c && c.stunnedUntilMs > now) factor = 0;
      else if (hero.guarding) factor = GUARD_SPEED_FACTOR;
      else if (c?.strike && now < c.strike.endMs) factor = STRIKE_SPEED_FACTOR;
      if (factor === 0) {
        hero.moving = false;
        continue;
      }
      const budget = (HERO_SPEED * factor * dtMs) / 1000;

      const steer = this.steering.get(hero.id);
      if (steer && steer.untilMs < now) this.steering.delete(hero.id);
      if (steer && steer.untilMs >= now) {
        const result = steerHero(hero.x, hero.z, steer.dx, steer.dz, budget, this.frozen, discs);
        Object.assign(hero, { x: result.x, z: result.z, targetX: result.x, targetZ: result.z, moving: true });
        // Pendant une frappe, le Seigneur garde la direction du coup.
        if (factor === 1) hero.heading = Math.atan2(steer.dx, steer.dz);
        continue;
      }

      const key = heroTargetId(hero.id);
      const path = this.paths.get(key);
      if (!path) {
        hero.moving = false;
        continue;
      }
      this.followHeroPath(hero, path, budget, discs);
      if (path.length === 0) {
        this.paths.delete(key);
        hero.moving = false;
      }
    }
  }

  private tick(now: number) {
    const { season } = getSeasonState(now);
    this.updateFreeze(now);
    this.expireProposals(now);
    if (!this.suddenDeathAnnounced && isSuddenDeath(now)) {
      this.suddenDeathAnnounced = true;
      this.events.push({ type: "suddenDeath" });
    }
    for (const lord of Object.values(this.state.lords)) {
      this.runEconomy(lord, season);
      this.runCouncil(lord, now);
    }
    this.reviveHeroes(now);
    this.runCharges();
    this.runEscorts(now);
    this.updateOrders();
    this.runGarrisons();
    this.resolveCombat(now);
    this.runMapEvents(now);
    this.runAi(now);
  }

  /** Au dégel, les trajets qui empruntaient la glace sont recalculés. */
  private updateFreeze(now: number) {
    const frozen = riversFrozen(now);
    if (frozen === this.frozen) return;
    this.frozen = frozen;
    if (frozen) return;
    for (const army of Object.values(this.state.armies)) {
      if (!army.moving) continue;
      const path = getNavGrid().findPath([army.x, army.z], [army.targetX, army.targetZ], false);
      if (path) {
        this.paths.set(army.id, path);
      } else {
        this.stop(army);
        this.notice(army.ownerId, "info", "Le dégel a rompu la glace : un régiment s'arrête au bord de la rivière.");
      }
    }
    for (const hero of Object.values(this.state.heroes)) {
      const key = heroTargetId(hero.id);
      if (!this.paths.has(key)) continue;
      const path = getNavGrid().findPath([hero.x, hero.z], [hero.targetX, hero.targetZ], false);
      if (path) {
        this.paths.set(key, path);
      } else {
        this.paths.delete(key);
        hero.moving = false;
      }
    }
  }

  private runEconomy(lord: Lord, season: Season) {
    const castleCount = castlesOf(this.state.castles, lord.id).length;
    const unrest = lord.unrestUntilMs > this.state.gameTimeMs;
    const resources = addResources(lord.resources, getProductionPerTick(lord.house, season, castleCount, { unrest }));
    const armies = this.armiesOf(lord.id);
    resources.food -= getUpkeepPerTick(armies) * upkeepMultiplier(this.state.gameTimeMs);

    if (resources.food >= 0) {
      lord.resources = resources;
      lord.starving = false;
      return;
    }

    resources.food = 0;
    lord.resources = resources;
    if (!lord.starving) {
      lord.starving = true;
      this.events.push({ type: "famine", lordId: lord.id });
    }
    for (const army of armies) {
      army.count -= UNITS[army.unit].size * FAMINE_LOSS_PER_TICK;
      if (army.count < ARMY_REMOVAL_THRESHOLD) this.destroyArmy(army, null);
    }
  }

  /** Poursuites (la cible bouge) et sièges (la cible change de camp). */
  private updateOrders() {
    for (const army of Object.values(this.state.armies)) {
      if (army.chaseTargetId) {
        const target = this.chasable(army.chaseTargetId);
        if (!target) {
          army.chaseTargetId = "";
          this.stop(army);
          continue;
        }
        const distance = Math.hypot(target.x - army.x, target.z - army.z);
        if (distance <= UNITS[army.unit].range * 0.8) {
          if (army.moving) this.stop(army);
        } else if (!army.moving || Math.hypot(target.x - army.targetX, target.z - army.targetZ) > CHASE_REPATH_DISTANCE) {
          const dest = getNavGrid().nearestPassable(target.x, target.z, this.frozen);
          if (dest) this.travel(army, dest, true);
        }
      }

      if (army.siegeTargetId) {
        const castle = this.state.castles[army.siegeTargetId];
        if (!castle || !this.areHostile(army.ownerId, castle.ownerId)) {
          army.siegeTargetId = "";
          army.besieging = false;
          continue;
        }
        const seat = SEATS[castle.id];
        if (army.moving && Math.hypot(seat.x - army.x, seat.z - army.z) <= siegeRange(army.unit) - 1) this.stop(army);
      }
    }
  }

  private resolveCombat(now: number) {
    const armies = Object.values(this.state.armies);
    for (const army of armies) {
      army.fighting = false;
      army.besieging = false;
      army.engagedId = "";
    }
    const heroes = Object.values(this.state.heroes).filter((h) => h.alive);
    for (const hero of heroes) {
      hero.fighting = false;
      hero.engagedId = "";
    }
    type HitEntry = { damage: number; topDamage: number; killerId: string; sourceId: string };
    const heroHits = new Map<string, HitEntry>();
    /** Régiment ennemi le plus proche qui frappe chaque Seigneur : sa suite ira le châtier. */
    const heroAttackers = new Map<string, { armyId: string; distance: number }>();

    const hits = new Map<string, HitEntry>();
    /** `sourceId` : auteur du coup le plus fort (régiment ou « hero:<id> »), étourdi en cas de parade parfaite. */
    const record = (into: typeof hits, id: string, damage: number, killerId: string, sourceId = "") => {
      const entry = into.get(id) ?? { damage: 0, topDamage: 0, killerId, sourceId };
      entry.damage += damage;
      if (damage > entry.topDamage) {
        entry.topDamage = damage;
        entry.killerId = killerId;
        entry.sourceId = sourceId;
      }
      into.set(id, entry);
    };
    const hit = (armyId: string, damage: number, killerId: string) => record(hits, armyId, damage, killerId);
    const siegeDamage = new Map<SeatId, Map<string, number>>();

    for (const attacker of armies) {
      const def = UNITS[attacker.unit];
      if ((this.armyStuns.get(attacker.id) ?? 0) > now) continue;
      let target: Army | null = null;
      let nearest = Infinity;
      for (const other of armies) {
        if (!this.areHostile(attacker.ownerId, other.ownerId)) continue;
        const d = Math.hypot(other.x - attacker.x, other.z - attacker.z);
        if (d <= def.range && d < nearest) {
          nearest = d;
          target = other;
        }
      }
      const multiplier = this.attackMultiplier(attacker, now);

      // Le Seigneur ennemi est une cible comme une autre, s'il est le plus proche.
      let heroTarget: Hero | null = null;
      for (const hero of heroes) {
        if (!this.areHostile(attacker.ownerId, hero.ownerId)) continue;
        const d = Math.hypot(hero.x - attacker.x, hero.z - attacker.z);
        if (d <= def.range && d < nearest) {
          nearest = d;
          heroTarget = hero;
        }
      }
      if (heroTarget) {
        attacker.fighting = true;
        attacker.engagedId = heroTargetId(heroTarget.id);
        heroTarget.fighting = true;
        const known = heroAttackers.get(heroTarget.id);
        if (!known || nearest < known.distance) heroAttackers.set(heroTarget.id, { armyId: attacker.id, distance: nearest });
        record(heroHits, heroTarget.id, (attacker.count * def.attack * multiplier * COMBAT_RATE) / HERO_DEFENSE, attacker.ownerId, attacker.id);
        continue;
      }

      if (target) {
        attacker.fighting = true;
        attacker.engagedId = target.id;
        target.fighting = true;
        hit(target.id, (attacker.count * def.attack * multiplier * COMBAT_RATE) / UNITS[target.unit].defense, attacker.ownerId);
        continue;
      }

      // Faute d'ennemi à portée, les assiégeants sapent les remparts.
      const castle = attacker.siegeTargetId ? this.state.castles[attacker.siegeTargetId] : null;
      if (!castle || !this.areHostile(attacker.ownerId, castle.ownerId)) continue;
      const seat = SEATS[castle.id];
      if (Math.hypot(seat.x - attacker.x, seat.z - attacker.z) > siegeRange(attacker.unit)) continue;

      attacker.fighting = true;
      attacker.besieging = true;
      attacker.engagedId = castleTargetId(castle.id);
      const byLord = siegeDamage.get(castle.id) ?? new Map<string, number>();
      const ruthless = siegeDamageMultiplier(this.state.lords[attacker.ownerId]?.house);
      byLord.set(attacker.ownerId, (byLord.get(attacker.ownerId) ?? 0) + attacker.count * def.siege * multiplier * ruthless * SIEGE_RATE);
      siegeDamage.set(castle.id, byLord);
      // La garnison riposte depuis les remparts.
      hit(attacker.id, (castleDefensePerTick(this.wallsOf(castle.ownerId)) * (0.4 + 0.6 * (castle.hp / castle.maxHp))) / def.defense, castle.ownerId);
    }

    // Deux Seigneurs à portée d'épée se frappent l'un l'autre, avant les soldats.
    for (const hero of heroes) {
      // Coup automatique : suspendu pendant les actions de combat, la garde ou l'étourdissement.
      // Les Seigneurs IA, eux, frappent par coups télégraphiés (`aiStrike`) face à un autre Seigneur.
      const c = this.combat.get(hero.id);
      const passive = !hero.guarding && !(c && (now - c.lastActionMs < PASSIVE_ATTACK_DELAY_MS || c.stunnedUntilMs > now));
      const foe = this.duelTarget(hero, heroes);
      if (foe) {
        hero.fighting = true;
        hero.engagedId = heroTargetId(foe.id);
        foe.fighting = true;
        if (passive && this.state.lords[hero.ownerId]?.kind !== "ai") {
          record(heroHits, foe.id, HERO_DAMAGE_PER_TICK * 2 * this.attackMultiplier(hero, now), hero.ownerId, heroTargetId(hero.id));
        }
        continue;
      }

      let target: Army | null = null;
      let nearest = HERO_RANGE;
      for (const army of armies) {
        if (!this.areHostile(hero.ownerId, army.ownerId)) continue;
        const d = Math.hypot(army.x - hero.x, army.z - hero.z);
        if (d <= nearest) {
          nearest = d;
          target = army;
        }
      }
      if (target) {
        hero.fighting = true;
        hero.engagedId = target.id;
        target.fighting = true;
        if (passive) hit(target.id, (HERO_DAMAGE_PER_TICK * this.attackMultiplier(hero, now)) / UNITS[target.unit].defense, hero.ownerId);
        continue;
      }

      // À l'assaut d'un château qu'il a chargé : le Seigneur sape les remparts, sous les traits de la garnison.
      const chargeId = this.charges.get(hero.id);
      const castle = chargeId?.startsWith("castle:") ? this.state.castles[chargeId.slice("castle:".length)] : null;
      if (castle && this.areHostile(hero.ownerId, castle.ownerId)) {
        const seat = SEATS[castle.id];
        if (Math.hypot(seat.x - hero.x, seat.z - hero.z) <= CASTLE_RADIUS + HERO_RANGE) {
          hero.fighting = true;
          hero.engagedId = castleTargetId(castle.id);
          const byLord = siegeDamage.get(castle.id) ?? new Map<string, number>();
          const ruthless = siegeDamageMultiplier(this.state.lords[hero.ownerId]?.house);
          byLord.set(hero.ownerId, (byLord.get(hero.ownerId) ?? 0) + HERO_SIEGE_DAMAGE_PER_TICK * this.attackMultiplier(hero, now) * ruthless);
          siegeDamage.set(castle.id, byLord);
          record(heroHits, hero.id, (castleDefensePerTick(this.wallsOf(castle.ownerId)) * (0.4 + 0.6 * (castle.hp / castle.maxHp))) / HERO_DEFENSE, castle.ownerId);
          continue;
        }
      }

      // Frappé de loin (archers…) : sa suite se porte contre l'agresseur.
      const attacker = heroAttackers.get(hero.id);
      if (attacker && this.state.armies[attacker.armyId]) hero.engagedId = attacker.armyId;
    }

    for (const [armyId, entry] of hits) {
      const army = this.state.armies[armyId];
      if (!army) continue;
      army.count -= entry.damage;
      if (army.count < ARMY_REMOVAL_THRESHOLD) this.destroyArmy(army, entry.killerId);
    }

    for (const hero of heroes) {
      const entry = heroHits.get(hero.id);
      if (!entry) {
        if (!hero.fighting) hero.hp = Math.min(hero.maxHp, hero.hp + HERO_REGEN_PER_TICK);
        continue;
      }
      if (hero.alive) this.damageHero(hero, entry.damage, entry.killerId, entry.sourceId, false, false);
    }

    const siegeFactor = isSuddenDeath(now) ? 1 + SUDDEN_DEATH_SIEGE_BONUS : 1;
    for (const castle of Object.values(this.state.castles)) {
      const byLord = siegeDamage.get(castle.id);
      if (!byLord) {
        castle.besieged = false;
        castle.hp = Math.min(castle.maxHp, castle.hp + castleRegenPerTick(this.wallsOf(castle.ownerId)));
        continue;
      }
      let total = 0;
      let leader = "";
      let leaderDamage = 0;
      for (const [lordId, damage] of byLord) {
        total += damage;
        if (damage > leaderDamage) {
          leaderDamage = damage;
          leader = lordId;
        }
      }
      if (!castle.besieged) this.events.push({ type: "siegeStarted", castleId: castle.id, attackerId: leader, ownerId: castle.ownerId });
      castle.besieged = true;
      castle.hp -= total * siegeFactor;
      if (castle.hp <= 0) this.captureCastle(castle, leader);
    }
  }

  private captureCastle(castle: Castle, conquerorId: string) {
    const previousId = castle.ownerId;
    const maxHp = castleMaxHp(this.wallsOf(conquerorId));
    Object.assign(castle, { ownerId: conquerorId, maxHp, hp: maxHp * CAPTURE_HP_RATIO, besieged: false });
    this.events.push({ type: "castleCaptured", castleId: castle.id, fromId: previousId, toId: conquerorId });

    for (const army of Object.values(this.state.armies)) {
      if (army.siegeTargetId === castle.id && !this.areHostile(army.ownerId, conquerorId)) {
        army.siegeTargetId = "";
        army.besieging = false;
      }
    }

    const previousLord = this.state.lords[previousId];
    if (previousLord && previousId !== conquerorId) this.swearVendetta(previousLord, conquerorId, "castle", castle.id);
    this.avengeVendetta(conquerorId, "castle", castle.id, (sworn) => sworn.swornCastleId === castle.id);

    const conqueror = this.state.lords[conquerorId];
    if (conqueror?.exiled) {
      conqueror.exiled = false;
      this.events.push({ type: "heirRestored", lordId: conquerorId, castleId: castle.id });
    }

    const previous = this.state.lords[previousId];
    if (previous && castlesOf(this.state.castles, previousId).length === 0) this.defeatLord(previous, conquerorId);

    if (castlesOf(this.state.castles, conquerorId).length === SEAT_IDS.length && this.crownedLordId !== conquerorId) {
      this.crownedLordId = conquerorId;
      this.events.push({ type: "crowned", lordId: conquerorId });
    }
  }

  /** Dernier château perdu : l'IA disparaît, le joueur se relève en Héritier en exil. */
  private defeatLord(lord: Lord, killerId: string) {
    this.avengeVendetta(killerId, "defeat", "", (sworn) => sworn.swornEnemyId === lord.id);
    if (lord.kind === "ai") {
      this.events.push({ type: "lordEliminated", lordId: lord.id, houseName: lord.house.name, killerId });
      this.removeLord(lord.id);
      return;
    }

    for (const army of this.armiesOf(lord.id)) {
      delete this.state.armies[army.id];
      this.forgetArmy(army.id);
    }
    const [campX, campZ] = this.findCampSite(lord);
    lord.exiled = true;
    lord.campX = campX;
    lord.campZ = campZ;
    lord.frenzyUntilMs = 0;
    lord.starving = false;
    const resources = { ...lord.resources };
    for (const id of RESOURCE_IDS) resources[id] *= HEIR_RESOURCE_RATIO;
    lord.resources = resources;
    this.spawnArmy(lord.id, "infantry");

    // Le Seigneur périt avec son dernier château : son Héritier se dresse au campement.
    const hero = this.state.heroes[lord.id];
    if (hero) hero.generation += hero.alive ? 1 : 0;
    this.spawnHero(lord);
    this.events.push({ type: "lordFallen", lordId: lord.id, killerId, campX, campZ });
    this.notice(lord.id, "info", `${heroDisplayName(lord.house.lord.name, this.state.heroes[lord.id].generation)} relève la bannière au campement d'exil.`);
  }

  /** Orée de forêt praticable, loin des châteaux ennemis mais pas trop des terres ancestrales. */
  private findCampSite(lord: Lord): Point {
    this.campSites ??= this.computeCampSites();
    const seat = SEATS[lord.seatId];
    let best: Point | null = null;
    let bestScore = -Infinity;
    for (const [x, z] of this.campSites) {
      let nearestHostile = Infinity;
      for (const castle of Object.values(this.state.castles)) {
        if (castle.ownerId === lord.id || !this.areHostile(lord.id, castle.ownerId)) continue;
        nearestHostile = Math.min(nearestHostile, Math.hypot(SEATS[castle.id].x - x, SEATS[castle.id].z - z));
      }
      const score = Math.min(nearestHostile, 120) - 0.35 * Math.hypot(seat.x - x, seat.z - z);
      if (score > bestScore) {
        bestScore = score;
        best = [x, z];
      }
    }
    if (best) return best;
    const [fx, fz] = seatFacing(lord.seatId);
    return getNavGrid().nearestPassable(seat.x - fx * 60, seat.z - fz * 60, false) ?? [seat.x + fx * 50, seat.z + fz * 50];
  }

  private computeCampSites(): Point[] {
    const terrain = getWorldTerrain();
    const nav = getNavGrid();
    const sites: Point[] = [];
    for (let x = -176; x <= 176; x += 8) {
      for (let z = -176; z <= 176; z += 8) {
        if (Math.hypot(x, z) > 175 || !nav.isPassable(x, z, false) || terrain.forestAt(x, z) > 0.15) continue;
        if (SEAT_IDS.some((id) => Math.hypot(SEATS[id].x - x, SEATS[id].z - z) < CAMP_MIN_CASTLE_DISTANCE)) continue;
        let edge = 0;
        for (let k = 0; k < 8; k++) {
          const angle = (k / 8) * Math.PI * 2;
          edge = Math.max(edge, terrain.forestAt(x + Math.cos(angle) * 11, z + Math.sin(angle) * 11));
        }
        if (edge > 0.6) sites.push([x, z]);
      }
    }
    return sites;
  }

  private destroyArmy(army: Army, killerId: string | null) {
    delete this.state.armies[army.id];
    this.forgetArmy(army.id);
    const owner = this.state.lords[army.ownerId];
    let bounty = 0;

    if (killerId && owner && killerId !== owner.id && this.isOathbreaker(owner)) {
      const killer = this.state.lords[killerId];
      if (killer) {
        killer.resources = { ...killer.resources, gold: killer.resources.gold + OATHBREAKER_BOUNTY_GOLD };
        bounty = OATHBREAKER_BOUNTY_GOLD;
      }
    }
    this.events.push({ type: "armyDestroyed", armyId: army.id, ownerId: army.ownerId, killerId, bounty });
  }

  private expireProposals(now: number) {
    for (const treaty of Object.values(this.state.treaties)) {
      if (treaty.status !== "pending" || now - treaty.sinceMs < PACT_PROPOSAL_TTL_MS) continue;
      delete this.state.treaties[treaty.id];
      const target = this.state.lords[treaty.targetId];
      this.notice(treaty.proposerId, "info", `Votre Pacte de Sang à ${target?.house.name ?? "cette Maison"} est resté sans réponse.`);
    }
  }

  /* --------------------------- Événements de carte --------------------------- */

  private activeMapEvent(): MapEvent | undefined {
    return Object.values(this.state.mapEvents)[0];
  }

  private runMapEvents(now: number) {
    const active = this.activeMapEvent();
    if (active) this.updateMapEvent(active, now);

    if (now < this.nextMapEventMs) return;
    while (this.nextMapEventMs <= now) this.nextMapEventMs += MAP_EVENT_INTERVAL_MS;
    if (!this.activeMapEvent()) this.spawnMapEvent(now);
  }

  /** Terre ferme, atteignable à pied depuis un château, loin des remparts. */
  private pickMapEventSite(): Point | null {
    const nav = getNavGrid();
    for (let attempt = 0; attempt < 120; attempt++) {
      const angle = this.mapEventRandom() * Math.PI * 2;
      const distance = Math.sqrt(this.mapEventRandom()) * MAP_EVENT_SPAWN_RADIUS;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (!nav.isPassable(x, z, false) || !this.hasClearance([x, z], MAP_EVENT_RADIUS * 0.5)) continue;

      let nearest: SeatId = SEAT_IDS[0];
      let nearestDistance = Infinity;
      for (const id of SEAT_IDS) {
        const d = Math.hypot(SEATS[id].x - x, SEATS[id].z - z);
        if (d < nearestDistance) {
          nearest = id;
          nearestDistance = d;
        }
      }
      if (nearestDistance < MAP_EVENT_CASTLE_CLEARANCE) continue;
      const [fromX, fromZ] = rallyPoint(nearest, 0);
      if (!nav.findPath([fromX, fromZ], [x, z], false)) continue;
      return [x, z];
    }
    return null;
  }

  private spawnMapEvent(now: number) {
    const site = this.pickMapEventSite();
    if (!site) return;
    const kind = MAP_EVENT_KINDS[Math.floor(this.mapEventRandom() * MAP_EVENT_KINDS.length)];
    const spec = MAP_EVENTS[kind];
    const event: MapEvent = {
      id: `evt${this.nextId++}`,
      kind,
      x: site[0],
      z: site[1],
      radius: MAP_EVENT_RADIUS,
      gold: spec.gold,
      food: spec.food,
      steel: spec.steel,
      spawnedMs: now,
      expiresMs: now + MAP_EVENT_LIFETIME_MS,
      claimantId: "",
      progressMs: 0,
      contested: false,
    };
    this.state.mapEvents[event.id] = event;
    this.events.push({ type: "mapEventSpawned", eventId: event.id, kind, x: event.x, z: event.z });
    this.mapEventEnvoyId = this.pickEnvoy(event);
  }

  /** La Maison IA la plus proche, si elle peut se passer d'un régiment au repos sans laisser son château nu. */
  private pickEnvoy(event: MapEvent): string {
    let best = "";
    let bestDistance = MAP_EVENT_AI_MAX_DISTANCE;
    for (const lord of Object.values(this.state.lords)) {
      if (lord.kind !== "ai" || this.idleArmies(lord.id).length < 2 || this.armiesOf(lord.id).length < 3) continue;
      const anchor = lordAnchor(this.state, lord);
      const d = Math.hypot(anchor.x - event.x, anchor.z - event.z);
      if (d < bestDistance) {
        best = lord.id;
        bestDistance = d;
      }
    }
    return best;
  }

  private idleArmies(lordId: string) {
    return this.armiesOf(lordId).filter((a) => !a.moving && !a.siegeTargetId && !a.chaseTargetId && a.role === "garrison");
  }

  private sendEnvoy(lord: Lord) {
    this.mapEventEnvoyId = "";
    const event = this.activeMapEvent();
    if (!event) return;
    const idle = this.idleArmies(lord.id);
    if (idle.length < 2) return;
    idle.sort((a, b) => Math.hypot(a.x - event.x, a.z - event.z) - Math.hypot(b.x - event.x, b.z - event.z));
    this.orderMove(idle[0], event.x, event.z, true);
  }

  /** Seigneurs présents dans la zone (régiment ou avatar), avec la distance de leur unité la plus proche du centre. */
  private lordsInZone(event: MapEvent): Map<string, number> {
    const present = new Map<string, number>();
    const note = (lordId: string, x: number, z: number) => {
      const d = Math.hypot(x - event.x, z - event.z);
      if (d > event.radius) return;
      present.set(lordId, Math.min(present.get(lordId) ?? Infinity, d));
    };
    for (const army of Object.values(this.state.armies)) note(army.ownerId, army.x, army.z);
    for (const hero of Object.values(this.state.heroes)) if (hero.alive) note(hero.ownerId, hero.x, hero.z);
    return present;
  }

  private updateMapEvent(event: MapEvent, now: number) {
    if (now >= event.expiresMs) {
      delete this.state.mapEvents[event.id];
      this.events.push({ type: "mapEventExpired", eventId: event.id, kind: event.kind });
      return;
    }

    const present = this.lordsInZone(event);
    if (present.size === 0) {
      Object.assign(event, { claimantId: "", progressMs: 0, contested: false });
      return;
    }
    // Le premier arrivé garde la main tant qu'il est dans la zone ; s'il part, le plus proche du centre la prend.
    if (!present.has(event.claimantId)) {
      event.claimantId = [...present.entries()].sort((a, b) => a[1] - b[1])[0][0];
      event.progressMs = 0;
    }
    event.contested = [...present.keys()].some((id) => id !== event.claimantId && this.areHostile(event.claimantId, id));
    if (event.contested) return;

    event.progressMs += TICK_MS;
    if (event.progressMs < MAP_EVENT_HOLD_MS) return;

    const winner = this.state.lords[event.claimantId];
    delete this.state.mapEvents[event.id];
    if (!winner) return;
    winner.resources = addResources(winner.resources, { gold: event.gold, food: event.food, steel: event.steel, influence: 0 });
    this.events.push({
      type: "mapEventClaimed",
      eventId: event.id,
      kind: event.kind,
      lordId: winner.id,
      gold: event.gold,
      food: event.food,
      steel: event.steel,
    });
    if (event.kind === "treasure") this.grantRelic(winner, "treasure");
  }

  /* ------------------------------- Vendetta ------------------------------- */

  /** Le Seigneur d'un joueur est tombé ou un de ses châteaux est perdu : son meurtrier devient Ennemi Juré. */
  private swearVendetta(victim: Lord, offenderId: string, cause: VendettaCause, castleId: SeatId | "") {
    if (victim.kind !== "player" || offenderId === victim.id || !this.state.lords[offenderId]) return;
    victim.swornEnemyId = offenderId;
    victim.swornCastleId = castleId;
    this.events.push({ type: "vendettaSworn", lordId: victim.id, enemyId: offenderId, cause, castleId });
  }

  /** Vengeance accomplie : bonus immédiat, la vendetta est close. `matches` dit si l'exploit correspond à la vendetta en cours. */
  private avengeVendetta(lordId: string, how: VendettaHow, castleId: SeatId | "", matches: (lord: Lord) => boolean) {
    const lord = this.state.lords[lordId];
    if (!lord || lord.kind !== "player" || !lord.swornEnemyId || !matches(lord)) return;
    const enemyId = lord.swornEnemyId;
    lord.swornEnemyId = "";
    lord.swornCastleId = "";
    lord.resources = addResources(lord.resources, { gold: VENDETTA_BONUS_GOLD, food: 0, steel: 0, influence: VENDETTA_BONUS_INFLUENCE });
    this.events.push({ type: "vendettaAvenged", lordId, enemyId, how, castleId });
  }

  /* ------------------------- Duel devant les portes ------------------------- */

  /** Duel gagné à l'ombre des remparts du vaincu : la garnison perd courage (PV du château). */
  private siegeDuelWon(loser: Lord, winnerId: string, x: number, z: number) {
    const winner = this.state.lords[winnerId];
    if (winner?.kind !== "player" || !this.areHostile(winnerId, loser.id)) return;

    let target: Castle | null = null;
    let nearest = SIEGE_DUEL_RADIUS;
    for (const castle of castlesOf(this.state.castles, loser.id)) {
      const d = Math.hypot(SEATS[castle.id].x - x, SEATS[castle.id].z - z);
      if (d < nearest) {
        target = castle;
        nearest = d;
      }
    }
    if (!target) return;
    const now = this.state.gameTimeMs;
    if ((this.duelBonusUntil.get(target.id) ?? 0) > now) return;

    // Jamais en dessous de 1 PV : c'est la garnison qui perd courage, pas le château qui tombe tout seul.
    const damage = Math.min(target.maxHp * SIEGE_DUEL_CASTLE_LOSS, Math.max(0, target.hp - 1));
    if (damage <= 0) return;
    target.hp -= damage;
    this.duelBonusUntil.set(target.id, now + SIEGE_DUEL_COOLDOWN_MS);
    this.events.push({ type: "siegeDuelWon", lordId: winnerId, loserId: loser.id, castleId: target.id, damage });
    this.grantRelic(winner, "duel");
  }

  /* ------------------------------ Seigneurs IA ------------------------------ */

  private runAi(now: number) {
    for (const lord of Object.values(this.state.lords)) {
      if (lord.kind !== "ai") continue;
      const brain = this.brains.get(lord.id) ?? { nextRecruitMs: now + AI_RECRUIT_INTERVAL_MS, nextOffensiveMs: Math.max(now, AI_GRACE_MS) };
      this.brains.set(lord.id, brain);
      const armies = this.armiesOf(lord.id);

      if (now >= brain.nextRecruitMs) {
        brain.nextRecruitMs = now + AI_RECRUIT_INTERVAL_MS;
        if (armies.length < AI_MAX_ARMIES) this.recruit(lord, this.pickAiUnit(), true);
      }

      this.defendCastles(lord);
      this.duelEnemyLord(lord);
      if (lord.id === this.mapEventEnvoyId) this.sendEnvoy(lord);

      if (now >= brain.nextOffensiveMs) {
        const idle = this.armiesOf(lord.id).filter((a) => !a.moving && !a.siegeTargetId && !a.chaseTargetId);
        if (this.armiesOf(lord.id).length >= AI_ATTACK_THRESHOLD && idle.length >= 2) {
          const target = this.chooseAiTarget(lord);
          if (target) {
            brain.nextOffensiveMs = now + (isSuddenDeath(now) ? SUDDEN_DEATH_AI_COOLDOWN_MS : AI_OFFENSIVE_COOLDOWN_MS);
            this.launchOffensive(lord, idle, target);
          }
        }
      }
    }
  }

  private pickAiUnit(): UnitType {
    let roll = this.random();
    for (const [unit, weight] of AI_UNIT_WEIGHTS) {
      roll -= weight;
      if (roll <= 0) return unit;
    }
    return "infantry";
  }

  /** Le Seigneur ennemi le plus proche, s'il est à portée d'épée. La cible d'une charge est choisie en premier. */
  private duelTarget(hero: Hero, heroes: Hero[]): Hero | null {
    const chargedId = this.charges.get(hero.id);
    let charged: Hero | null = null;
    let nearest: Hero | null = null;
    let nearestDist = HERO_RANGE;
    for (const other of heroes) {
      if (other.id === hero.id || !this.areHostile(hero.ownerId, other.ownerId)) continue;
      const distance = Math.hypot(other.x - hero.x, other.z - hero.z);
      if (distance > HERO_RANGE) continue;
      if (chargedId === heroTargetId(other.id)) charged = other;
      if (distance <= nearestDist) {
        nearestDist = distance;
        nearest = other;
      }
    }
    return charged ?? nearest;
  }

  /**
   * Warrok sort de sa porte si un Seigneur ennemi approche, et il le poursuit jusqu'à la laisse.
   * S'il s'éloigne, Warrok regagne son poste.
   */
  private duelEnemyLord(lord: Lord) {
    const hero = this.livingHero(lord);
    if (!hero) return;
    const [homeX, homeZ] = this.heroSpawnPoint(lord);
    let foe: Hero | null = null;
    let best = HERO_DUEL_SALLY;
    for (const other of Object.values(this.state.heroes)) {
      const owner = this.state.lords[other.ownerId];
      // Seulement un joueur : sinon les Seigneurs IA quittent leur porte pour se battre entre eux.
      if (!other.alive || owner?.kind !== "player" || !this.areHostile(lord.id, other.ownerId)) continue;
      const distance = Math.hypot(other.x - homeX, other.z - homeZ);
      if (distance < best) {
        best = distance;
        foe = other;
      }
    }
    const away = Math.hypot(hero.x - homeX, hero.z - homeZ);
    if (foe && away <= HERO_DUEL_LEASH) {
      this.charges.set(hero.id, heroTargetId(foe.id));
      this.advanceCharge(hero, { id: heroTargetId(foe.id), kind: "hero", x: foe.x, z: foe.z });
      this.aiStrike(hero, foe, this.state.gameTimeMs);
      return;
    }
    this.charges.delete(hero.id);
    if (away <= 4) {
      if (hero.moving) this.haltHero(hero);
      return;
    }
    if (hero.moving && Math.hypot(hero.targetX - homeX, hero.targetZ - homeZ) < 2) return;
    const path = getNavGrid().findPath([hero.x, hero.z], [homeX, homeZ], this.frozen);
    if (!path) return;
    this.paths.set(heroTargetId(hero.id), path);
    hero.targetX = homeX;
    hero.targetZ = homeZ;
    hero.moving = true;
  }

  /** Les régiments au repos se portent contre les assiégeants de leurs châteaux. */
  private defendCastles(lord: Lord) {
    for (const castle of castlesOf(this.state.castles, lord.id)) {
      if (!castle.besieged) continue;
      const seat = SEATS[castle.id];
      const besiegers = Object.values(this.state.armies).filter(
        (a) => a.besieging && a.siegeTargetId === castle.id && this.areHostile(lord.id, a.ownerId),
      );
      if (besiegers.length === 0) continue;
      for (const army of this.armiesOf(lord.id)) {
        if (army.moving || army.siegeTargetId || army.chaseTargetId) continue;
        if (Math.hypot(army.x - seat.x, army.z - seat.z) > AI_DEFENSE_RADIUS) continue;
        const nearest = besiegers.reduce((a, b) => (Math.hypot(a.x - army.x, a.z - army.z) <= Math.hypot(b.x - army.x, b.z - army.z) ? a : b));
        this.orderChase(army, nearest.id, true);
      }
    }
  }

  /** Les Parjures d'abord (la prime d'Or), sinon le château hostile le plus proche. */
  private chooseAiTarget(lord: Lord): AiTarget | null {
    const capital = capitalOf(this.state, lord);
    if (!capital) return null;
    const home = SEATS[capital.id];
    const distance = (x: number, z: number) => Math.hypot(x - home.x, z - home.z);

    const oathbreakers = Object.values(this.state.lords).filter((l) => l.id !== lord.id && this.isOathbreaker(l) && this.areHostile(lord.id, l.id));
    let bestArmy: Army | null = null;
    for (const army of Object.values(this.state.armies)) {
      if (!oathbreakers.some((l) => l.id === army.ownerId)) continue;
      if (!bestArmy || distance(army.x, army.z) < distance(bestArmy.x, bestArmy.z)) bestArmy = army;
    }
    if (bestArmy) return { kind: "army", id: bestArmy.id, lordId: bestArmy.ownerId };

    const now = this.state.gameTimeMs;
    const hostileCastles = Object.values(this.state.castles).filter(
      (c) => this.areHostile(lord.id, c.ownerId) && (this.protectedUntil.get(c.ownerId) ?? 0) <= now,
    );
    const preferred = hostileCastles.filter((c) => oathbreakers.some((l) => l.id === c.ownerId));
    const pool = preferred.length > 0 ? preferred : hostileCastles;
    let bestCastle: Castle | null = null;
    for (const castle of pool) {
      if (!bestCastle || distance(SEATS[castle.id].x, SEATS[castle.id].z) < distance(SEATS[bestCastle.id].x, SEATS[bestCastle.id].z)) bestCastle = castle;
    }
    return bestCastle ? { kind: "castle", id: bestCastle.id, lordId: bestCastle.ownerId } : null;
  }

  /** Une vague de régiments au repos part, sauf une garnison laissée au château ; sans plafond pendant l'Assaut Final. */
  private launchOffensive(lord: Lord, idle: Army[], target: AiTarget) {
    const capital = capitalOf(this.state, lord);
    const home = capital ? SEATS[capital.id] : { x: 0, z: 0 };
    const sorted = [...idle].sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z));
    const cap = isSuddenDeath(this.state.gameTimeMs) ? sorted.length : AI_OFFENSIVE_MAX_ARMIES;
    let launched = 0;
    for (const army of sorted.slice(1, 1 + cap)) {
      const ok = target.kind === "army" ? this.orderChase(army, target.id, true) : this.orderSiege(army, target.id, true);
      if (ok) launched++;
    }
    if (launched > 0) this.events.push({ type: "offensive", attackerId: lord.id, targetLordId: target.lordId });
  }

  /* ------------------------------ Utilitaires ------------------------------ */

  private areHostile(a: string, b: string) {
    if (a === b) return false;
    return findTreatyBetween(this.state.treaties, a, b)?.status !== "active";
  }

  /** Furie du traître, Ferveur du Conseil, aura du Seigneur et Forge (régiments seulement) s'additionnent. */
  private attackMultiplier(unit: { id: string; ownerId: string; x: number; z: number }, now: number) {
    const lord = this.state.lords[unit.ownerId];
    let multiplier = 1;
    if (lord && this.state.armies[unit.id]) multiplier += FORGE_ATTACK_BONUS * lord.upgrades.forge;
    if ((this.inspired.get(unit.id) ?? 0) > now) multiplier += EXECUTE_INSPIRE_BONUS;
    if (lord && lord.frenzyUntilMs > now) multiplier += BETRAYAL_ATTACK_BONUS;
    if (lord && lord.fervorUntilMs > now) multiplier += FERVOR_ATTACK_BONUS;
    if (lordAuraCovers(this.state, unit.ownerId, unit.x, unit.z)) multiplier += LORD_AURA_ATTACK_BONUS;
    return multiplier;
  }

  private isOathbreaker(lord: Lord) {
    return lord.oathbreakerUntilMs > this.state.gameTimeMs;
  }

  private armiesOf(lordId: string) {
    return Object.values(this.state.armies).filter((a) => a.ownerId === lordId);
  }

  private findSeatFor(preferred: SeatId): SeatId | null {
    const available = (seatId: SeatId) => {
      const owner = this.state.lords[this.state.castles[seatId]?.ownerId ?? ""];
      return !owner || owner.kind === "ai";
    };
    if (available(preferred)) return preferred;
    return SEAT_IDS.find(available) ?? null;
  }

  private createAiLord(seatId: SeatId): Lord {
    const id = aiLordId(seatId);
    const lord: Lord = {
      id,
      kind: "ai",
      house: getPresetHouseForSeat(seatId),
      seatId,
      resources: { ...STARTING_RESOURCES },
      oathbreakerUntilMs: 0,
      frenzyUntilMs: 0,
      starving: false,
      exiled: false,
      campX: 0,
      campZ: 0,
      unrestUntilMs: 0,
      fervorUntilMs: 0,
      councilId: "",
      councilExpiresMs: 0,
      nextCouncilMs: 0,
      swornEnemyId: "",
      swornCastleId: "",
      upgrades: { ...NO_UPGRADES },
      relics: [],
    };
    this.state.lords[id] = lord;
    return lord;
  }

  private spawnGarrison(lordId: string) {
    this.spawnArmy(lordId, "infantry");
    this.spawnArmy(lordId, "archer");
  }

  private removeLord(lordId: string) {
    delete this.state.lords[lordId];
    delete this.state.heroes[lordId];
    this.paths.delete(heroTargetId(lordId));
    this.steering.delete(lordId);
    this.charges.delete(lordId);
    this.focus.delete(lordId);
    this.combat.delete(lordId);
    this.recentDilemmas.delete(lordId);
    this.brains.delete(lordId);
    this.protectedUntil.delete(lordId);
    for (const other of Object.values(this.state.lords)) {
      if (other.swornEnemyId === lordId) Object.assign(other, { swornEnemyId: "", swornCastleId: "" });
    }
    for (const army of this.armiesOf(lordId)) {
      delete this.state.armies[army.id];
      this.forgetArmy(army.id);
    }
    for (const treaty of Object.values(this.state.treaties)) {
      if (treaty.proposerId === lordId || treaty.targetId === lordId) delete this.state.treaties[treaty.id];
    }
  }

  /** Emplacements de rassemblement : devant le château principal, ou en cercle autour du campement. */
  private spawnSlots(lord: Lord): { slots: Point[]; facing: Point } {
    const capital = capitalOf(this.state, lord);
    if (capital) {
      return { slots: Array.from({ length: 25 }, (_, i) => rallyPoint(capital.id, i)), facing: seatFacing(capital.id) };
    }
    const slots = Array.from({ length: 25 }, (_, i): Point => {
      const angle = i * 2.4;
      const radius = 10 + 4 * Math.floor(i / 6);
      return [lord.campX + Math.cos(angle) * radius, lord.campZ + Math.sin(angle) * radius];
    });
    const d = Math.hypot(lord.campX, lord.campZ) || 1;
    return { slots, facing: [-lord.campX / d, -lord.campZ / d] };
  }

  private spawnArmy(ownerId: string, unit: UnitType) {
    const lord = this.state.lords[ownerId];
    if (!lord) return;
    const own = this.armiesOf(ownerId);
    const nav = getNavGrid();
    const { slots, facing } = this.spawnSlots(lord);
    const free = slots.find(([x, z]) => nav.isPassable(x, z, false) && !own.some((a) => Math.hypot(a.x - x, a.z - z) < 5));
    const [x, z] = free ?? slots[0];
    const army: Army = {
      id: this.newId("a"),
      ownerId,
      unit,
      count: UNITS[unit].size,
      x,
      z,
      moving: false,
      targetX: x,
      targetZ: z,
      heading: Math.atan2(facing[0], facing[1]),
      fighting: false,
      siegeTargetId: "",
      chaseTargetId: "",
      engagedId: "",
      besieging: false,
      role: "garrison",
    };
    this.state.armies[army.id] = army;
  }

  /** Oublie tout ce que la simulation retenait d'un régiment disparu. */
  private forgetArmy(armyId: string) {
    this.paths.delete(armyId);
    this.duties.delete(armyId);
    this.escortRepaths.delete(armyId);
    this.armyStuns.delete(armyId);
    this.inspired.delete(armyId);
  }

  private createTreaty(proposerId: string, targetId: string, status: "pending" | "active") {
    const treaty = { id: this.newId("t"), proposerId, targetId, status, sinceMs: this.state.gameTimeMs };
    this.state.treaties[treaty.id] = treaty;
    return treaty;
  }

  private notice(to: string, tone: NoticeTone, message: string) {
    this.events.push({ type: "notice", to, tone, message });
  }

  private newId(prefix: string) {
    return `${prefix}${this.nextId++}`;
  }

  /* ------------------------------ Outils de test ------------------------------ */

  /** Force la position d'un régiment (scénarios de test uniquement). */
  debugPlaceArmy(armyId: string, x: number, z: number) {
    const army = this.state.armies[armyId];
    if (!army) return;
    army.x = army.targetX = x;
    army.z = army.targetZ = z;
    army.moving = false;
    this.paths.delete(army.id);
  }

  /** Force la position du Seigneur d'un joueur (scénarios de test uniquement). */
  debugPlaceHero(lordId: string, x: number, z: number) {
    const hero = this.state.heroes[lordId];
    if (!hero) return;
    hero.x = hero.targetX = x;
    hero.z = hero.targetZ = z;
    hero.moving = false;
    this.paths.delete(heroTargetId(lordId));
    this.steering.delete(lordId);
  }
}
