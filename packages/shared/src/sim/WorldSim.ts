import {
  CAPTURE_HP_RATIO,
  CASTLE_DEFENSE_PER_TICK,
  CASTLE_MAX_HP,
  CASTLE_RADIUS,
  CASTLE_REGEN_PER_TICK,
  castleTargetId,
  HEIR_RESOURCE_RATIO,
  SIEGE_RATE,
  siegeRange,
} from "../castles";
import {
  BETRAYAL_ATTACK_BONUS,
  BETRAYAL_FRENZY_MS,
  OATHBREAKER_BOUNTY_GOLD,
  OATHBREAKER_MS,
  PACT_INFLUENCE_COST,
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
import { getPresetHouseForSeat, SEAT_IDS, type House, type SeatId } from "../houses";
import { clampToMap, rallyPoint, SEATS, seatFacing } from "../map";
import { RESOURCE_IDS, STARTING_RESOURCES, TICK_MS } from "../resources";
import { getSeasonState, riversFrozen, type Season } from "../seasons";
import { getWorldTerrain } from "../terrain/heightmap";
import { getNavGrid, type Point } from "../terrain/navigation";
import { MAX_ARMIES_PER_LORD, UNITS, type UnitType } from "../units";
import {
  capitalOf,
  castlesOf,
  findTreatyBetween,
  treatyPartner,
  type Army,
  type Castle,
  type Command,
  type Lord,
  type NoticeTone,
  type WorldEvent,
  type WorldSnapshot,
} from "../world";

const MAX_TIME_SCALE = 60;
/** Soldats tués par tick = effectif × attaque × COMBAT_RATE / défense adverse. */
const COMBAT_RATE = 0.04;
/** Part d'un régiment complet perdue à chaque tick de famine. */
const FAMINE_LOSS_PER_TICK = 0.02;
const ARMY_REMOVAL_THRESHOLD = 0.5;
/** Une cible poursuivie qui s'éloigne de plus de cette distance de la destination déclenche un nouveau trajet. */
const CHASE_REPATH_DISTANCE = 6;

/* Comportement des seigneurs IA (en temps de jeu). */
const AI_GRACE_MS = 120_000;
const AI_RECRUIT_INTERVAL_MS = 25_000;
const AI_MAX_ARMIES = 6;
const AI_ATTACK_THRESHOLD = 3;
const AI_OFFENSIVE_COOLDOWN_MS = 75_000;
const AI_DEFENSE_RADIUS = 90;
const AI_UNIT_WEIGHTS: [UnitType, number][] = [
  ["infantry", 0.5],
  ["archer", 0.3],
  ["cavalry", 0.2],
];

/** Un campement d'exil se dresse loin des châteaux, à l'orée d'une forêt. */
const CAMP_MIN_CASTLE_DISTANCE = 55;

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

/**
 * Simulation autoritaire du monde, sans dépendance réseau ni rendu.
 * Exécutée par le serveur Colyseus (source de vérité) ou localement en mode solo.
 */
export class WorldSim {
  readonly state: WorldSnapshot = { gameTimeMs: 0, timeScale: 1, lords: {}, armies: {}, treaties: {}, castles: {} };
  private events: WorldEvent[] = [];
  private nextId = 1;
  private readonly paths = new Map<string, Point[]>();
  private readonly brains = new Map<string, AiBrain>();
  /** Un nouveau venu n'est pas pris pour cible par les offensives IA pendant ce délai. */
  private readonly protectedUntil = new Map<string, number>();
  private campSites: Point[] | null = null;
  private frozen = false;
  private crownedLordId: string | null = null;
  private random: () => number;

  constructor(private readonly options: WorldSimOptions = {}) {
    let seed = (options.seed ?? 0x5eed) >>> 0;
    this.random = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (const seatId of SEAT_IDS) {
      const lord = this.createAiLord(seatId);
      this.state.castles[seatId] = { id: seatId, ownerId: lord.id, hp: CASTLE_MAX_HP, maxHp: CASTLE_MAX_HP, besieged: false };
      this.spawnGarrison(lord.id);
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
    };
    this.state.lords[playerId] = lord;
    Object.assign(castle, { ownerId: playerId, hp: castle.maxHp, besieged: false });
    if (castlesOf(this.state.castles, previousOwner).length === 0) this.removeLord(previousOwner);
    this.spawnArmy(playerId, "infantry");
    this.protectedUntil.set(playerId, this.state.gameTimeMs + AI_GRACE_MS);

    if (seatId !== house.seatId) {
      this.notice(playerId, "info", `${SEATS[house.seatId].name} est déjà tenu : votre Maison s'installe à ${SEATS[seatId].name}.`);
    }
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
      Object.assign(castle, { ownerId: aiId, hp: castle.maxHp, besieged: false });
      if (!existing) {
        this.createAiLord(castle.id);
        this.spawnGarrison(aiId);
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
        if (army) this.orderMove(army, command.x, command.z);
        return;
      }
      case "siege": {
        const army = this.ownArmy(lord, command.armyId);
        if (army) this.orderSiege(army, command.castleId);
        return;
      }
      case "chase": {
        const army = this.ownArmy(lord, command.armyId);
        if (army) this.orderChase(army, command.targetArmyId);
        return;
      }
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
    }
  }

  private ownArmy(lord: Lord, armyId: string) {
    const army = this.state.armies[armyId];
    return army && army.ownerId === lord.id ? army : null;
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

  private orderChase(army: Army, targetArmyId: string, silent = false) {
    const target = this.state.armies[targetArmyId];
    if (!target || target.id === army.id) return false;
    army.chaseTargetId = target.id;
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
    if (lord.resources.influence < PACT_INFLUENCE_COST) {
      return this.notice(lord.id, "error", `Il faut ${PACT_INFLUENCE_COST} Influence pour proposer un Pacte de Sang.`);
    }
    lord.resources = { ...lord.resources, influence: lord.resources.influence - PACT_INFLUENCE_COST };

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
      const chaseOwner = army.chaseTargetId ? this.state.armies[army.chaseTargetId]?.ownerId : null;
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
      cursor = nextTick;
      this.state.gameTimeMs = cursor;
      this.tick(cursor);
    }
    this.moveArmies(end - cursor);
    this.state.gameTimeMs = end;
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
    for (const army of Object.values(this.state.armies)) {
      if (!army.moving) continue;
      // Un régiment en mission marque l'arrêt tant qu'il est aux prises avec l'ennemi.
      if (army.fighting && (army.siegeTargetId || army.chaseTargetId)) continue;

      const path = this.paths.get(army.id) ?? [[army.targetX, army.targetZ] as Point];
      let budget = (UNITS[army.unit].speed * dtMs) / 1000;
      while (budget > 0 && path.length > 0) {
        const [wx, wz] = path[0];
        const dx = wx - army.x;
        const dz = wz - army.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 1e-6) army.heading = Math.atan2(dx, dz);
        if (distance <= budget) {
          army.x = wx;
          army.z = wz;
          budget -= distance;
          path.shift();
        } else {
          army.x += (dx / distance) * budget;
          army.z += (dz / distance) * budget;
          budget = 0;
        }
      }
      if (path.length === 0) {
        this.paths.delete(army.id);
        army.moving = false;
      } else {
        this.paths.set(army.id, path);
      }
    }
  }

  private tick(now: number) {
    const { season } = getSeasonState(now);
    this.updateFreeze(now);
    this.expireProposals(now);
    for (const lord of Object.values(this.state.lords)) this.runEconomy(lord, season);
    this.updateOrders();
    this.resolveCombat(now);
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
  }

  private runEconomy(lord: Lord, season: Season) {
    const castleCount = castlesOf(this.state.castles, lord.id).length;
    const resources = addResources(lord.resources, getProductionPerTick(lord.house, season, castleCount));
    const armies = this.armiesOf(lord.id);
    resources.food -= getUpkeepPerTick(armies);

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
        const target = this.state.armies[army.chaseTargetId];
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

    const hits = new Map<string, { damage: number; topDamage: number; killerId: string }>();
    const hit = (armyId: string, damage: number, killerId: string) => {
      const entry = hits.get(armyId) ?? { damage: 0, topDamage: 0, killerId };
      entry.damage += damage;
      if (damage > entry.topDamage) {
        entry.topDamage = damage;
        entry.killerId = killerId;
      }
      hits.set(armyId, entry);
    };
    const siegeDamage = new Map<SeatId, Map<string, number>>();

    for (const attacker of armies) {
      const def = UNITS[attacker.unit];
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
      const multiplier = this.attackMultiplier(attacker.ownerId, now);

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
      byLord.set(attacker.ownerId, (byLord.get(attacker.ownerId) ?? 0) + attacker.count * def.siege * multiplier * SIEGE_RATE);
      siegeDamage.set(castle.id, byLord);
      // La garnison riposte depuis les remparts.
      hit(attacker.id, (CASTLE_DEFENSE_PER_TICK * (0.4 + 0.6 * (castle.hp / castle.maxHp))) / def.defense, castle.ownerId);
    }

    for (const [armyId, entry] of hits) {
      const army = this.state.armies[armyId];
      if (!army) continue;
      army.count -= entry.damage;
      if (army.count < ARMY_REMOVAL_THRESHOLD) this.destroyArmy(army, entry.killerId);
    }

    for (const castle of Object.values(this.state.castles)) {
      const byLord = siegeDamage.get(castle.id);
      if (!byLord) {
        castle.besieged = false;
        castle.hp = Math.min(castle.maxHp, castle.hp + CASTLE_REGEN_PER_TICK);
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
      castle.hp -= total;
      if (castle.hp <= 0) this.captureCastle(castle, leader);
    }
  }

  private captureCastle(castle: Castle, conquerorId: string) {
    const previousId = castle.ownerId;
    Object.assign(castle, { ownerId: conquerorId, hp: castle.maxHp * CAPTURE_HP_RATIO, besieged: false });
    this.events.push({ type: "castleCaptured", castleId: castle.id, fromId: previousId, toId: conquerorId });

    for (const army of Object.values(this.state.armies)) {
      if (army.siegeTargetId === castle.id && !this.areHostile(army.ownerId, conquerorId)) {
        army.siegeTargetId = "";
        army.besieging = false;
      }
    }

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
    if (lord.kind === "ai") {
      this.events.push({ type: "lordEliminated", lordId: lord.id, houseName: lord.house.name, killerId });
      this.removeLord(lord.id);
      return;
    }

    for (const army of this.armiesOf(lord.id)) {
      delete this.state.armies[army.id];
      this.paths.delete(army.id);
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
    this.events.push({ type: "lordFallen", lordId: lord.id, killerId, campX, campZ });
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
    this.paths.delete(army.id);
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

      if (now >= brain.nextOffensiveMs) {
        const idle = this.armiesOf(lord.id).filter((a) => !a.moving && !a.siegeTargetId && !a.chaseTargetId);
        if (this.armiesOf(lord.id).length >= AI_ATTACK_THRESHOLD && idle.length >= 2) {
          const target = this.chooseAiTarget(lord);
          if (target) {
            brain.nextOffensiveMs = now + AI_OFFENSIVE_COOLDOWN_MS;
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

  /** Tous les régiments au repos partent, sauf une garnison laissée au château. */
  private launchOffensive(lord: Lord, idle: Army[], target: AiTarget) {
    const capital = capitalOf(this.state, lord);
    const home = capital ? SEATS[capital.id] : { x: 0, z: 0 };
    const sorted = [...idle].sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z));
    let launched = 0;
    for (const army of sorted.slice(1)) {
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

  private attackMultiplier(lordId: string, now: number) {
    const lord = this.state.lords[lordId];
    return lord && lord.frenzyUntilMs > now ? 1 + BETRAYAL_ATTACK_BONUS : 1;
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
    this.brains.delete(lordId);
    this.protectedUntil.delete(lordId);
    for (const army of this.armiesOf(lordId)) {
      delete this.state.armies[army.id];
      this.paths.delete(army.id);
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
    };
    this.state.armies[army.id] = army;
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
}
