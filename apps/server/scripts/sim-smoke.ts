import {
  aiLordId,
  CASTLE_MAX_HP,
  castlesOf,
  castleTargetId,
  GARRISON_ENGAGE_RADIUS,
  GARRISON_LEASH_RADIUS,
  getNavGrid,
  soldierDiscs,
  steerHero,
  getDilemma,
  getProductionPerTick,
  getSeasonState,
  getUnitCost,
  getUpkeepPerTick,
  getWorldTerrain,
  lordAuraCovers,
  MAX_ESCORT_ARMIES,
  maxEscortArmies,
  reinforceCost,
  SUDDEN_DEATH_MS,
  pactInfluenceCost,
  parseCommand,
  PRESET_HOUSES,
  RIVERS,
  riversFrozen,
  sanitizeHouse,
  SEAT_IDS,
  SEATS,
  seatFacing,
  WorldSim,
  type Army,
  type Hero,
  type House,
  type Lord,
  type LordTraitId,
  type Point,
  type SeatId,
  type WorldEvent,
} from "@realms/shared";

let failures = 0;
function check(label: string, condition: boolean, detail = "") {
  console.log(`${condition ? "✔" : "✘"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures++;
}

const houseFor = (seatId: SeatId) => PRESET_HOUSES.find((h) => h.seatId === seatId)!;
const armiesOf = (sim: WorldSim, lordId: string) => Object.values(sim.state.armies).filter((a) => a.ownerId === lordId);
/** Avance seconde par seconde (temps de jeu), jusqu'à `gameMs` ou au premier événement attendu. */
const run = (sim: WorldSim, gameMs: number, until?: (e: WorldEvent) => boolean) => {
  const collect: WorldEvent[] = [];
  for (let t = 0; t < gameMs; t += 1000) {
    sim.step(1000 / sim.state.timeScale);
    const events = sim.drainEvents();
    collect.push(...events);
    if (until && events.some(until)) break;
  }
  return collect;
};
const rich = (sim: WorldSim, lordId: string) => {
  sim.state.lords[lordId].resources = { gold: 99_999, food: 99_999, steel: 99_999, influence: 999 };
};

/* ---------------- 1. Arrivée, recrutement, châteaux ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  const join = sim.addPlayer("p1", houseFor("north"));
  check("le joueur rejoint le Nord", join.ok && sim.state.castles.north.ownerId === "p1");
  check("5 châteaux à pleine santé", Object.values(sim.state.castles).every((c) => c.hp === CASTLE_MAX_HP) && Object.keys(sim.state.castles).length === 5);
  check("l'IA du Nord a cédé la place", !sim.state.lords[aiLordId("north")]);

  const before = sim.state.lords.p1.resources.gold;
  sim.handleCommand("p1", { type: "recruit", unit: "cavalry" });
  check("coût de la cavalerie prélevé", sim.state.lords.p1.resources.gold === before - getUnitCost("cavalry", houseFor("north")).gold);
  const mine = armiesOf(sim, "p1");
  const nav = getNavGrid();
  check("régiments apparus sur la terre ferme", mine.every((a) => nav.isPassable(a.x, a.z, false)), mine.map((a) => `${a.x.toFixed(0)},${a.z.toFixed(0)}`).join(" "));

  const one = getProductionPerTick(houseFor("north"), "summer", 1).gold;
  const two = getProductionPerTick(houseFor("north"), "summer", 2).gold;
  const zero = getProductionPerTick(houseFor("north"), "summer", 0).gold;
  check("bonus de production par château conquis", two > one && zero < one, `0:${zero} 1:${one} 2:${two}`);

  sim.removePlayer("p1");
  check("au départ, le Nord revient à une IA", sim.state.castles.north.ownerId === aiLordId("north") && !!sim.state.lords[aiLordId("north")]);
}

/* ---------------- 2. Eau, contournement, rivières gelées ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", houseFor("north"));
  const terrain = getWorldTerrain();
  const nav = getNavGrid();
  const army = armiesOf(sim, "p1")[0];

  // Point au milieu de la Sombre-Eau et deux rives opposées.
  const river = RIVERS[0].points;
  const [ax, az] = river[2];
  const [bx, bz] = river[3];
  const mid: Point = [(ax + bx) / 2, (az + bz) / 2];
  const len = Math.hypot(bx - ax, bz - az);
  const perp: Point = [-(bz - az) / len, (bx - ax) / len];
  const bankA = nav.nearestPassable(mid[0] + perp[0] * 22, mid[1] + perp[1] * 22, false)!;
  const bankB = nav.nearestPassable(mid[0] - perp[0] * 22, mid[1] - perp[1] * 22, false)!;
  check("le milieu de la rivière est de l'eau", terrain.isWater(...mid) && terrain.isRiver(...mid));

  sim.drainEvents();
  sim.handleCommand("p1", { type: "move", armyId: army.id, x: mid[0], z: mid[1] });
  const refused = sim.drainEvents().some((e) => e.type === "notice" && e.tone === "error");
  check("marche dans la rivière refusée en été", refused && !army.moving);

  sim.handleCommand("p1", { type: "move", armyId: army.id, x: 0, z: 400 });
  check("marche vers la mer refusée", !army.moving);

  sim.debugPlaceArmy(army.id, ...bankA);
  sim.handleCommand("p1", { type: "move", armyId: army.id, x: bankB[0], z: bankB[1] });
  let wet = 0;
  let travelled = 0;
  let last: Point = [army.x, army.z];
  sim.state.timeScale = 1;
  for (let i = 0; i < 4000 && army.moving; i++) {
    sim.step(250);
    if (terrain.isWater(army.x, army.z)) wet++;
    travelled += Math.hypot(army.x - last[0], army.z - last[1]);
    last = [army.x, army.z];
  }
  const straight = Math.hypot(bankB[0] - bankA[0], bankB[1] - bankA[1]);
  check("traversée en été : contournement sans se mouiller", !army.moving && wet === 0 && travelled > straight * 1.3, `ligne droite ${straight.toFixed(0)}, parcouru ${travelled.toFixed(0)}, pas dans l'eau ${wet}`);

  // Plein hiver : la rivière gèle.
  sim.state.gameTimeMs = 420_000 + 120_000;
  sim.step(1000);
  check("rivières gelées en plein hiver", riversFrozen(sim.state.gameTimeMs));
  sim.debugPlaceArmy(army.id, ...bankA);
  sim.drainEvents();
  sim.handleCommand("p1", { type: "move", armyId: army.id, x: mid[0], z: mid[1] });
  check("marche sur la rivière gelée acceptée", army.moving);
  sim.handleCommand("p1", { type: "move", armyId: army.id, x: bankB[0], z: bankB[1] });
  travelled = 0;
  last = [army.x, army.z];
  for (let i = 0; i < 4000 && army.moving; i++) {
    sim.step(250);
    travelled += Math.hypot(army.x - last[0], army.z - last[1]);
    last = [army.x, army.z];
  }
  check("traversée directe sur la glace", travelled < straight * 1.1, `parcouru ${travelled.toFixed(0)} pour ${straight.toFixed(0)}`);
}

/* ---------------- 3. Siège, capture, chute et restauration ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", houseFor("north"));
  sim.addPlayer("p2", houseFor("crown"));
  rich(sim, "p1");
  for (let i = 0; i < 7; i++) sim.handleCommand("p1", { type: "recruit", unit: i % 2 ? "infantry" : "cavalry" });
  const host = armiesOf(sim, "p1");
  check("ost de 8 régiments levé", host.length === 8, String(host.length));

  // Les régiments arrivent devant Port-Aurore (côté opposé au point de ralliement du défenseur).
  const crown = SEATS.crown;
  host.forEach((army, i) => sim.debugPlaceArmy(army.id, crown.x - 70 + (i % 4) * 6, crown.z - 30 + Math.floor(i / 4) * 6));
  for (const army of armiesOf(sim, "p2")) sim.debugPlaceArmy(army.id, crown.x + 120, crown.z + 120);
  for (const army of host) sim.handleCommand("p1", { type: "siege", armyId: army.id, castleId: "crown" });
  check("ordres de siège acceptés", host.every((a) => a.siegeTargetId === "crown" && a.moving));

  sim.state.timeScale = 10;
  const events = run(sim, 240_000, (e) => e.type === "lordFallen");
  const started = events.find((e) => e.type === "siegeStarted");
  const captured = events.find((e) => e.type === "castleCaptured");
  const fallen = events.find((e) => e.type === "lordFallen");
  check("le siège commence", started?.type === "siegeStarted" && started.castleId === "crown");
  check("Port-Aurore change de mains", captured?.type === "castleCaptured" && captured.toId === "p1" && sim.state.castles.crown.ownerId === "p1");
  check("le château conquis garde une garnison réduite", sim.state.castles.crown.hp < CASTLE_MAX_HP);

  const heir = sim.state.lords.p2;
  check("le seigneur tombe : l'Héritier en exil prend la relève", fallen?.type === "lordFallen" && heir?.exiled === true);
  const heirArmies = armiesOf(sim, "p2");
  check("campement d'exil + 1 régiment loyaliste", heirArmies.length === 1 && heirArmies[0].unit === "infantry", `${heirArmies.length} régiment(s), camp ${heir.campX.toFixed(0)},${heir.campZ.toFixed(0)}`);
  check("campement sur la terre ferme, à l'orée d'une forêt", getNavGrid().isPassable(heir.campX, heir.campZ, false));
  check("l'héritier conserve la moitié des ressources", heir.resources.gold < 600);
  check("le camp est loin du château perdu", Math.hypot(heir.campX - crown.x, heir.campZ - crown.z) > 50);

  const p1Castles = castlesOf(sim.state.castles, "p1").length;
  check("le conquérant tient 2 châteaux", p1Castles === 2);
  const heirHero = sim.state.heroes.p2;
  check(
    "le dernier château perdu, l'Héritier remplace le Seigneur au campement",
    // Le Seigneur a pu tomber une première fois en défendant ses remparts : génération ≥ 2.
    heirHero?.alive === true && heirHero.generation >= 2 && Math.hypot(heirHero.x - heir.campX, heirHero.z - heir.campZ) < 15,
    `génération ${heirHero?.generation}, à ${Math.hypot(heirHero.x - heir.campX, heirHero.z - heir.campZ).toFixed(1)} du camp`,
  );

  // L'héritier lève une armée depuis son camp et reprend le siège ancestral.
  rich(sim, "p2");
  for (let i = 0; i < 5; i++) sim.handleCommand("p2", { type: "recruit", unit: "infantry" });
  const loyalists = armiesOf(sim, "p2");
  check("recrutement au campement", loyalists.length === 6 && loyalists.every((a) => Math.hypot(a.x - heir.campX, a.z - heir.campZ) < 40));
  for (const army of armiesOf(sim, "p1")) sim.debugPlaceArmy(army.id, SEATS.north.x, SEATS.north.z + 60);
  loyalists.forEach((army, i) => sim.debugPlaceArmy(army.id, crown.x - 60 + i * 5, crown.z - 25));
  for (const army of loyalists) sim.handleCommand("p2", { type: "siege", armyId: army.id, castleId: "crown" });
  const events2 = run(sim, 240_000, (e) => e.type === "heirRestored");
  const restored = events2.find((e) => e.type === "heirRestored");
  check("l'héritier reprend son siège", restored?.type === "heirRestored" && sim.state.castles.crown.ownerId === "p2" && !sim.state.lords.p2.exiled);
}

/* ---------------- 4. Une IA sans château disparaît ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", houseFor("north"));
  rich(sim, "p1");
  for (let i = 0; i < 7; i++) sim.handleCommand("p1", { type: "recruit", unit: "infantry" });
  const target = SEATS.west;
  const defenders = armiesOf(sim, aiLordId("west"));
  for (const army of defenders) sim.debugPlaceArmy(army.id, target.x + 10, target.z + 150);
  armiesOf(sim, "p1").forEach((army, i) => {
    sim.debugPlaceArmy(army.id, target.x + 60, target.z - 20 + i * 5);
    sim.handleCommand("p1", { type: "siege", armyId: army.id, castleId: "west" });
  });
  sim.state.timeScale = 10;
  const events = run(sim, 240_000, (e) => e.type === "lordEliminated");
  const eliminated = events.find((e) => e.type === "lordEliminated");
  check("Cendrefort tombe et son seigneur IA est éliminé", eliminated?.type === "lordEliminated" && !sim.state.lords[aiLordId("west")] && sim.state.castles.west.ownerId === "p1");
}

/* ---------------- 5. IA offensive : les Parjures d'abord ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true, seed: 7 });
  sim.addPlayer("p1", houseFor("north"));
  sim.state.timeScale = 10;
  // Délai de grâce de 5 min : le joueur trahit juste avant sa fin (le statut de Parjure dure aussi 5 min).
  const early = run(sim, 280_000);
  sim.handleCommand("p1", { type: "proposePact", targetId: aiLordId("crown") });
  const treaty = Object.values(sim.state.treaties)[0];
  sim.handleCommand("p1", { type: "betray", treatyId: treaty.id });
  check("le joueur est Parjure", sim.state.lords.p1.oathbreakerUntilMs > sim.state.gameTimeMs);
  check("aucune offensive pendant le délai de grâce", !early.some((e) => e.type === "offensive"));

  // La première vague part à 5 min ; on s'arrête avant la chute du château.
  const events = run(sim, 30_000);
  const offensives = events.filter((e): e is Extract<WorldEvent, { type: "offensive" }> => e.type === "offensive");
  const sizes = ["crown", "south", "east", "west"].map((s) => armiesOf(sim, aiLordId(s as SeatId)).length);
  check("les IA recrutent jusqu'à 3 régiments et plus", sizes.every((n) => n >= 3), sizes.join(","));
  check("des offensives sont lancées", offensives.length > 0, offensives.map((o) => `${o.attackerId}→${o.targetLordId}`).join(" "));
  check("le Parjure est la cible prioritaire", offensives.length > 0 && offensives.every((o) => o.targetLordId === "p1"));
  const marching = Object.values(sim.state.armies).filter((a) => a.ownerId.startsWith("ai:") && (a.siegeTargetId || a.chaseTargetId));
  const homeGuards = ["crown", "south", "east", "west"].every((s) => armiesOf(sim, aiLordId(s as SeatId)).some((a) => !a.siegeTargetId && !a.chaseTargetId));
  check("chaque IA garde une garnison", homeGuards, `${marching.length} régiments IA en campagne`);
}

/* ---------------- 6. Traits du Seigneur ---------------- */
{
  const withTraits = (seatId: SeatId, traits: LordTraitId[]): House => ({ ...houseFor(seatId), lord: { name: "Lord Test", traits } });

  // Fin Stratège : même trajet, 15 % plus vite.
  const travelled = (traits: LordTraitId[]) => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", withTraits("north", traits));
    const army = armiesOf(sim, "p1")[0];
    sim.handleCommand("p1", { type: "move", armyId: army.id, x: army.x + 40, z: army.z + 10 });
    let distance = 0;
    for (let i = 0; i < 8; i++) {
      const [x, z] = [army.x, army.z];
      sim.step(250);
      distance += Math.hypot(army.x - x, army.z - z);
    }
    return distance;
  };
  const fast = travelled(["strategist", "steward"]);
  const normal = travelled(["charismatic", "steward"]);
  check("Fin Stratège : +15 % de vitesse des régiments", Math.abs(fast / normal - 1.15) < 0.01, `${normal.toFixed(2)} → ${fast.toFixed(2)}`);

  // Impitoyable : mêmes assiégeants, 20 % de dégâts en plus.
  const siegeLoss = (traits: LordTraitId[]) => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", withTraits("north", traits));
    rich(sim, "p1");
    for (let i = 0; i < 2; i++) sim.handleCommand("p1", { type: "recruit", unit: "infantry" });
    sim.debugPlaceHero("p1", SEATS.north.x, SEATS.north.z + 30);
    const west = SEATS.west;
    for (const army of armiesOf(sim, aiLordId("west"))) sim.debugPlaceArmy(army.id, west.x + 20, west.z + 150);
    armiesOf(sim, "p1").forEach((army, i) => {
      sim.debugPlaceArmy(army.id, west.x + 26, west.z - 6 + i * 6);
      sim.handleCommand("p1", { type: "siege", armyId: army.id, castleId: "west" });
    });
    run(sim, 10_000);
    return CASTLE_MAX_HP - sim.state.castles.west.hp;
  };
  const brutal = siegeLoss(["ruthless", "steward"]);
  const gentle = siegeLoss(["strategist", "steward"]);
  check("Impitoyable : +20 % de dégâts de siège", Math.abs(brutal / gentle - 1.2) < 0.01, `${gentle.toFixed(1)} → ${brutal.toFixed(1)} PV`);

  // Charismatique : le Pacte de Sang coûte 7 Influence au lieu de 10.
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", withTraits("north", ["charismatic", "ruthless"]));
  sim.addPlayer("p2", withTraits("crown", ["strategist", "ruthless"]));
  const i1 = sim.state.lords.p1.resources.influence;
  const i2 = sim.state.lords.p2.resources.influence;
  sim.handleCommand("p1", { type: "proposePact", targetId: aiLordId("south") });
  sim.handleCommand("p2", { type: "proposePact", targetId: aiLordId("east") });
  check(
    "Charismatique : Pacte de Sang à -30 % d'Influence",
    pactInfluenceCost(sim.state.lords.p1.house) === 7 &&
      Math.abs(i1 - sim.state.lords.p1.resources.influence - 7) < 1e-9 &&
      Math.abs(i2 - sim.state.lords.p2.resources.influence - 10) < 1e-9,
  );

  // Intendant : +15 % de Vivres et d'Or.
  const steward = getProductionPerTick(withTraits("north", ["steward", "ruthless"]), "summer");
  const plain = getProductionPerTick(withTraits("north", ["strategist", "ruthless"]), "summer");
  check(
    "Intendant : +15 % de Vivres et d'Or, Acier inchangé",
    Math.abs(steward.food / plain.food - 1.15) < 1e-9 && Math.abs(steward.gold / plain.gold - 1.15) < 1e-9 && steward.steel === plain.steel,
  );

  // Validation réseau du Seigneur.
  const custom = sanitizeHouse({ ...houseFor("north"), lord: { name: "  Lord Aldric ", traits: ["strategist", "ruthless"] } });
  const tooMany = sanitizeHouse({ ...houseFor("north"), lord: { name: "Lord Aldric", traits: ["strategist", "ruthless", "steward"] } });
  const twice = sanitizeHouse({ ...houseFor("north"), lord: { name: "Lord Aldric", traits: ["steward", "steward"] } });
  const legacy = sanitizeHouse({ id: "corbelune", isCustom: false });
  check("Seigneur valide conservé (nom nettoyé)", custom?.lord.name === "Lord Aldric" && custom.lord.traits.join() === "strategist,ruthless");
  check("traits invalides : Seigneur par défaut de la Maison", tooMany?.lord.name === "Lord Corvin" && twice?.lord.name === "Lord Corvin" && legacy?.lord.traits.length === 2);
}

/* ---------------- 7. Le Seigneur sur la carte ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", houseFor("north"));
  const hero = sim.state.heroes.p1;
  const nav = getNavGrid();
  const terrain = getWorldTerrain();
  check(
    "le Seigneur apparaît devant son château principal",
    !!hero && hero.alive && nav.isPassable(hero.x, hero.z, false) && Math.hypot(hero.x - SEATS.north.x, hero.z - SEATS.north.z) < 40,
    hero ? `${hero.x.toFixed(0)},${hero.z.toFixed(0)}` : "absent",
  );
  const aiHeroes = SEAT_IDS.filter((id) => id !== "north").map((id) => sim.state.heroes[aiLordId(id)]);
  const duel = new WorldSim({ allowTimeScale: true });
  duel.addPlayer("p1", houseFor("north"));
  const challenger = duel.state.heroes.p1;
  const warrok = duel.state.heroes[aiLordId("east")];
  const [fx, fz] = seatFacing("east");
  const gateX = warrok.x;
  const gateZ = warrok.z;
  const spot = getNavGrid().nearestPassable(warrok.x + fx * 40, warrok.z + fz * 40, false);
  check("terrain d'affrontement praticable", !!spot);
  if (spot) {
    challenger.x = spot[0];
    challenger.z = spot[1];
    challenger.targetX = spot[0];
    challenger.targetZ = spot[1];
    const before = warrok.hp;
    const duelEvents = run(duel, 12_000);
    check(
      "Warrok sort et les deux Seigneurs se frappent",
      warrok.hp < before && challenger.hp < challenger.maxHp && warrok.fighting && challenger.engagedId === `hero:${warrok.id}`,
      `${before - warrok.hp} PV`,
    );
    check(
      "Warrok frappe par coups télégraphiés (fauche, écrasement)",
      duelEvents.some((e) => e.type === "heroStrike" && e.heroId === warrok.id && (e.strike === "brute" || e.strike === "smash")),
    );
    challenger.x = SEATS.north.x;
    challenger.z = SEATS.north.z;
    challenger.moving = false;
    run(duel, 25_000);
    check("Warrok regagne sa porte quand le Seigneur s'éloigne", Math.hypot(warrok.x - gateX, warrok.z - gateZ) < 12, `${Math.hypot(warrok.x - gateX, warrok.z - gateZ).toFixed(0)} m`);
  }

  check(
    "chaque seigneur IA attend devant son château",
    aiHeroes.every((hero, index) => {
      const seat = SEATS[SEAT_IDS.filter((id) => id !== "north")[index]];
      return !!hero?.alive && Math.hypot(hero.x - seat.x, hero.z - seat.z) < 40;
    }) && !sim.state.heroes[aiLordId("north")],
  );

  sim.drainEvents();
  sim.handleCommand("p1", { type: "heroMove", x: 0, z: 400 });
  check("marche du Seigneur vers la mer refusée", !hero.moving && sim.drainEvents().some((e) => e.type === "notice" && e.tone === "error"));

  // Vue incarnée : cap droit vers la mer, le Seigneur s'arrête (ou longe) la côte sans jamais se mouiller.
  const toSea = parseCommand({ type: "heroSteer", dx: -3, dz: -4 });
  check("direction normalisée par la validation réseau", toSea?.type === "heroSteer" && Math.abs(Math.hypot(toSea.dx, toSea.dz) - 1) < 1e-9);
  let wet = 0;
  for (let i = 0; i < 400; i++) {
    if (i % 4 === 0) sim.handleCommand("p1", toSea!);
    sim.step(250);
    if (terrain.isWater(hero.x, hero.z) || !nav.isPassable(hero.x, hero.z, false)) wet++;
  }
  check("marche directe : jamais dans l'eau, toujours sur l'île", wet === 0 && Math.hypot(hero.x, hero.z) <= 186, `à ${hero.x.toFixed(0)},${hero.z.toFixed(0)}`);

  sim.handleCommand("p1", { type: "heroSteer", dx: 0, dz: 0 });
  sim.step(250);
  check("arrêt sur consigne nulle", !hero.moving);
  sim.handleCommand("p1", { type: "heroSteer", dx: 1, dz: 0 });
  for (let i = 0; i < 12; i++) sim.step(250);
  const [sx, sz] = [hero.x, hero.z];
  sim.step(250);
  check("sans consigne renouvelée, le Seigneur s'arrête (perte de connexion)", !hero.moving && hero.x === sx && hero.z === sz);

  // Aura : +10 % d'attaque pour les régiments proches du Seigneur.
  const damageWithHero = (heroOffset: number) => {
    const s = new WorldSim({ allowTimeScale: true });
    s.addPlayer("p1", houseFor("north"));
    const mine = armiesOf(s, "p1")[0];
    const [foe, archers] = armiesOf(s, aiLordId("crown"));
    const spot: Point = [-60, -40];
    s.debugPlaceArmy(mine.id, ...spot);
    s.debugPlaceArmy(foe.id, spot[0] + 5, spot[1]);
    s.debugPlaceArmy(archers.id, 150, 120);
    s.debugPlaceHero("p1", spot[0] - heroOffset, spot[1]);
    const before = foe.count;
    s.step(1000);
    return {
      loss: before - (s.state.armies[foe.id]?.count ?? 0),
      covered: lordAuraCovers(s.state, "p1", mine.x, mine.z),
    };
  };
  const near = damageWithHero(15);
  const far = damageWithHero(120);
  check("aura du Seigneur : +10 % d'attaque à proximité", near.covered && !far.covered && Math.abs(near.loss / far.loss - 1.1) < 0.01, `${far.loss.toFixed(3)} → ${near.loss.toFixed(3)}`);

  // Le Seigneur tombe au combat : son Héritier reprend l'épée.
  const s = new WorldSim({ allowTimeScale: true });
  s.addPlayer("p1", houseFor("north"));
  const foes = armiesOf(s, aiLordId("crown"));
  const trap: Point = [-60, -40];
  s.debugPlaceHero("p1", ...trap);
  foes.forEach((army, i) => s.debugPlaceArmy(army.id, trap[0] + 3 + i * 2, trap[1] + 2));
  // Hors de portée de la garnison (qui, sinon, volerait au secours de son Seigneur).
  for (const army of armiesOf(s, "p1")) s.debugPlaceArmy(army.id, SEATS.north.x, SEATS.north.z + 200);
  const events = run(s, 240_000, (e) => e.type === "heroFallen");
  const fallen = events.find((e): e is Extract<WorldEvent, { type: "heroFallen" }> => e.type === "heroFallen");
  const dead = s.state.heroes.p1;
  check("le Seigneur peut tomber au combat", !!fallen && !dead.alive && fallen.killerId === aiLordId("crown"), fallen ? `${fallen.fallenName} → ${fallen.heirName}` : "");
  check("l'Héritier porte le nom du père et un numéro de règne", fallen?.heirName === "Lord Corvin II" && dead.generation === 2);
  run(s, 21_000);
  const heir = s.state.heroes.p1;
  check(
    "l'Héritier reprend l'épée devant le château après le deuil",
    heir.alive && heir.hp === heir.maxHp && Math.hypot(heir.x - SEATS.north.x, heir.z - SEATS.north.z) < 40,
  );
}

/* ---------------- 8. Conseil Restreint ---------------- */
{
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", { ...houseFor("north"), lord: { name: "Lord Aldric", traits: ["ruthless", "steward"] } });
  const lord = sim.state.lords.p1;
  check("premier Conseil prévu entre 2 et 3 minutes", lord.nextCouncilMs >= 120_000 && lord.nextCouncilMs <= 180_000, `${(lord.nextCouncilMs / 1000).toFixed(0)} s`);
  sim.state.timeScale = 10;
  run(sim, 110_000);
  check("pas de Conseil avant 2 minutes", lord.councilId === "");
  run(sim, 75_000);
  check("le Conseil Restreint se réunit", lord.councilId !== "" && !!getDilemma(lord.councilId), lord.councilId);

  // Dilemme de l'espion, imposé pour vérifier ses effets.
  Object.assign(lord, { councilId: "spy", councilExpiresMs: sim.state.gameTimeMs + 60_000 });
  sim.handleCommand("p1", { type: "councilChoice", councilId: "granary", choice: 0 });
  check("réponse à un autre dilemme ignorée", lord.councilId === "spy");

  lord.resources = { gold: 10, food: 0, steel: 0, influence: 0 };
  sim.drainEvents();
  sim.handleCommand("p1", { type: "councilChoice", councilId: "spy", choice: 1 });
  check("choix trop coûteux refusé, le Conseil reste ouvert", lord.councilId === "spy" && sim.drainEvents().some((e) => e.type === "notice" && e.tone === "error"));

  lord.resources = { gold: 100, food: 0, steel: 0, influence: 0 };
  const now = sim.state.gameTimeMs;
  sim.handleCommand("p1", { type: "councilChoice", councilId: "spy", choice: 0 });
  check("exécution publique : +15 Influence, +10 pour un Impitoyable", lord.resources.influence === 25, String(lord.resources.influence));
  check("tension accrue après l'exécution", lord.unrestUntilMs === now + 60_000);
  check("prochain Conseil dans 2 à 3 minutes", lord.councilId === "" && lord.nextCouncilMs >= now + 120_000 && lord.nextCouncilMs <= now + 180_000);
  const calm = getProductionPerTick(lord.house, "summer", 1);
  const tense = getProductionPerTick(lord.house, "summer", 1, { unrest: true });
  check("la tension réduit la production de 25 %", Math.abs(tense.gold / calm.gold - 0.75) < 1e-9);

  Object.assign(lord, { councilId: "spy", councilExpiresMs: sim.state.gameTimeMs + 60_000 });
  sim.handleCommand("p1", { type: "councilChoice", councilId: "spy", choice: 1 });
  check("soudoyer l'espion : +80 Acier pour 50 Or", lord.resources.steel === 80 && lord.resources.gold === 50);

  Object.assign(lord, { councilId: "deserters", councilExpiresMs: sim.state.gameTimeMs + 60_000 });
  const before = armiesOf(sim, "p1").length;
  sim.handleCommand("p1", { type: "councilChoice", councilId: "deserters", choice: 0 });
  check("enrôler les déserteurs rallie un régiment", armiesOf(sim, "p1").length === before + 1);

  Object.assign(lord, { councilId: "tournament", councilExpiresMs: sim.state.gameTimeMs + 5_000 });
  sim.drainEvents();
  const expired = run(sim, 10_000);
  check("sans décision, le Conseil se disperse", lord.councilId === "" && expired.some((e) => e.type === "notice" && e.message.includes("dispersé")));
}

/* ---------------- 9. Suite du Seigneur et garnison du château ---------------- */
{
  const nav = getNavGrid();
  const terrain = getWorldTerrain();
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  /** Quelques secondes de jeu, tick par tick. */
  const stepFor = (sim: WorldSim, ms: number, each?: () => void) => {
    for (let t = 0; t < ms; t += 100) {
      sim.step(100);
      each?.();
    }
  };
  /** Clairière dégagée, loin de tout château : aucune garnison ne s'y mêlera. */
  const openLand = (): Point => {
    for (let x = -160; x <= 160; x += 10) {
      for (let z = -160; z <= 160; z += 10) {
        if (Object.values(SEATS).some((s) => Math.hypot(s.x - x, s.z - z) < 100)) continue;
        let free = true;
        for (let k = 0; k < 16 && free; k++) free = nav.isPassable(x + Math.cos(k * 0.39) * 32, z + Math.sin(k * 0.39) * 32, false);
        if (free && nav.isPassable(x, z, false)) return [x, z];
      }
    }
    throw new Error("aucune clairière");
  };
  const setup = (extra: number) => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", houseFor("north"));
    rich(sim, "p1");
    for (let i = 0; i < extra; i++) sim.handleCommand("p1", { type: "recruit", unit: i % 3 === 0 ? "archer" : "infantry" });
    return sim;
  };
  const rolesOf = (sim: WorldSim, role: string) => armiesOf(sim, "p1").filter((a) => a.role === role);

  // Validation réseau des nouvelles consignes.
  check(
    "consignes de rôle validées côté serveur",
    parseCommand({ type: "setRole", armyId: "a1", role: "escort" })?.type === "setRole" &&
      parseCommand({ type: "setRole", armyId: "a1", role: "general" }) === null &&
      parseCommand({ type: "setRole", role: "escort" }) === null &&
      parseCommand({ type: "callEscort" })?.type === "callEscort" &&
      parseCommand({ type: "dismissEscort" })?.type === "dismissEscort" &&
      parseCommand({ type: "heroCharge", targetId: "x".repeat(200) }) === null &&
      parseCommand({ type: "heroCharge", targetId: "castle:west" })?.type === "heroCharge",
  );

  // Rôle par défaut et plafond de la suite.
  {
    const sim = setup(6);
    check("tout régiment recruté est en garnison par défaut", Object.values(sim.state.armies).every((a) => a.role === "garrison"), String(armiesOf(sim, "p1").length));
    sim.state.timeScale = 1;
    sim.drainEvents();
    sim.handleCommand("p1", { type: "callEscort" });
    check(
      `« appeler la suite » : ${MAX_ESCORT_ARMIES} régiments au plus, le reste garde le château`,
      rolesOf(sim, "escort").length === MAX_ESCORT_ARMIES && rolesOf(sim, "garrison").length === armiesOf(sim, "p1").length - MAX_ESCORT_ARMIES,
      `${rolesOf(sim, "escort").length} en suite`,
    );
    const fifth = rolesOf(sim, "garrison")[0];
    sim.drainEvents();
    sim.handleCommand("p1", { type: "setRole", armyId: fifth.id, role: "escort" });
    check("un 5e régiment ne peut pas rejoindre la suite", fifth.role === "garrison" && sim.drainEvents().some((e) => e.type === "notice" && e.tone === "error"));

    // Renvoyer un régiment libère une place.
    const first = rolesOf(sim, "escort")[0];
    sim.handleCommand("p1", { type: "setRole", armyId: first.id, role: "garrison" });
    sim.handleCommand("p1", { type: "setRole", armyId: fifth.id, role: "escort" });
    check("une place libérée peut être reprise", first.role === "garrison" && fifth.role === "escort");

    // Un ordre direct fait quitter la suite.
    sim.handleCommand("p1", { type: "move", armyId: fifth.id, x: fifth.x + 10, z: fifth.z });
    check("un ordre de marche direct fait quitter la suite", fifth.role === "garrison");

    // Les régiments trop éloignés du Seigneur ne répondent pas à l'appel.
    const far = setup(2);
    const [stray] = armiesOf(far, "p1");
    far.debugPlaceArmy(stray.id, SEATS.north.x, SEATS.north.z + 200);
    far.debugPlaceHero("p1", SEATS.north.x, SEATS.north.z + 20);
    for (const army of armiesOf(far, "p1")) if (army.id !== stray.id) far.debugPlaceArmy(army.id, SEATS.north.x + 400, SEATS.north.z);
    far.handleCommand("p1", { type: "callEscort" });
    check("l'appel ne porte pas au-delà du rayon de la suite", rolesOf(far, "escort").length === 0);
  }

  // Suite en marche : formation derrière le Seigneur, sans se mouiller ; la garnison ne bouge pas.
  {
    const sim = setup(6);
    sim.handleCommand("p1", { type: "callEscort" });
    const hero = sim.state.heroes.p1;
    const guards = rolesOf(sim, "garrison");
    const posts = guards.map((a) => [a.x, a.z] as Point);
    const dest = nav.nearestPassable(hero.x + 60, hero.z + 90, false)!;
    sim.handleCommand("p1", { type: "heroMove", x: dest[0], z: dest[1] });
    let wet = 0;
    stepFor(sim, 40_000, () => {
      for (const army of rolesOf(sim, "escort")) if (terrain.isWater(army.x, army.z)) wet++;
    });
    const escorts = rolesOf(sim, "escort");
    const behind = escorts.every((a) => (a.x - hero.x) * Math.sin(hero.heading) + (a.z - hero.z) * Math.cos(hero.heading) < 0);
    check("la suite rejoint le Seigneur parti au loin", !hero.moving && escorts.every((a) => dist(a, hero) < 45), escorts.map((a) => dist(a, hero).toFixed(0)).join(","));
    check("la suite se range derrière lui, jamais dans l'eau", behind && wet === 0, `eau : ${wet}`);
    check("la garnison reste à son poste", guards.every((a, i) => Math.hypot(a.x - posts[i][0], a.z - posts[i][1]) < 0.01 && !a.moving));
  }

  // Clic droit en forêt : à 50 ms par image le Seigneur ne s'arrête pas après un pas et contourne les troncs.
  {
    for (const [from, to] of [
      [[-15, 58], [7, 127]],
      [[61, 109], [4, 140]],
    ] as [Point, Point][]) {
      const sim = new WorldSim({ allowTimeScale: true });
      sim.addPlayer("p1", PRESET_HOUSES.find((h) => h.seatId === "north")!);
      sim.debugPlaceHero("p1", from[0], from[1]);
      const hero = sim.state.heroes.p1;
      sim.handleCommand("p1", { type: "heroMove", x: to[0], z: to[1] });
      for (let t = 0; t < 60_000 && hero.moving; t += 50) sim.step(50);
      const left = Math.hypot(to[0] - hero.x, to[1] - hero.z);
      check(`clic droit à ${from} → ${to} : le Seigneur arrive à moins de 5 m`, left < 5, `reste ${left.toFixed(1)} m`);
    }
  }

  // Traversée d'une rivière (été) : la suite contourne l'eau avec le pathfinding A*.
  {
    const sim = setup(2);
    sim.handleCommand("p1", { type: "callEscort" });
    // Tronçon large de la Sombre-Eau (en amont, le lit est plus étroit qu'une cellule de la grille de navigation).
    const river = RIVERS[0].points;
    const [ax, az] = river[1];
    const [bx, bz] = river[2];
    const mid: Point = [(ax + bx) / 2, (az + bz) / 2];
    const len = Math.hypot(bx - ax, bz - az);
    const perp: Point = [-(bz - az) / len, (bx - ax) / len];
    const bankA = nav.nearestPassable(mid[0] + perp[0] * 22, mid[1] + perp[1] * 22, false)!;
    const bankB = nav.nearestPassable(mid[0] - perp[0] * 22, mid[1] - perp[1] * 22, false)!;
    const hero = sim.state.heroes.p1;
    sim.debugPlaceHero("p1", ...bankA);
    rolesOf(sim, "escort").forEach((a, i) => sim.debugPlaceArmy(a.id, ...(nav.nearestPassable(bankA[0] + i * 8, bankA[1] + 4, false) ?? bankA)));
    sim.handleCommand("p1", { type: "heroMove", x: bankB[0], z: bankB[1] });
    let wet = 0;
    stepFor(sim, 90_000, () => {
      for (const army of rolesOf(sim, "escort")) if (terrain.isWater(army.x, army.z)) wet++;
    });
    const escorts = rolesOf(sim, "escort");
    check("la suite franchit la rivière par le gué, sans se mouiller", wet === 0 && escorts.every((a) => dist(a, hero) < 50), `eau : ${wet}, ${escorts.map((a) => dist(a, hero).toFixed(0)).join(",")}`);
  }

  // Attaque coordonnée sur un régiment ennemi (charge F), puis retour en formation.
  {
    const sim = setup(6);
    sim.handleCommand("p1", { type: "callEscort" });
    const [spotX, spotZ] = openLand();
    const hero = sim.state.heroes.p1;
    sim.debugPlaceHero("p1", spotX, spotZ);
    const escorts = rolesOf(sim, "escort");
    escorts.forEach((a, i) => sim.debugPlaceArmy(a.id, spotX - 11 + (i % 2) * 22, spotZ - 15 - Math.floor(i / 2) * 16));
    const guards = rolesOf(sim, "garrison");
    const posts = guards.map((a) => [a.x, a.z] as Point);
    const [foe, other] = armiesOf(sim, aiLordId("crown"));
    sim.debugPlaceArmy(other.id, 150, 120);
    sim.debugPlaceArmy(foe.id, spotX + 5, spotZ + 34);

    sim.handleCommand("p1", { type: "heroCharge", targetId: foe.id });
    check("la charge met le Seigneur en marche", hero.moving && sim.state.armies[foe.id] !== undefined);
    // La simulation raisonne au tick (1 s de jeu) : un tick pour la charge, la suite réagit aussitôt.
    stepFor(sim, 1100);
    check(
      "tous les régiments de la suite attaquent la cible du Seigneur",
      escorts.every((a) => a.chaseTargetId === foe.id),
      escorts.map((a) => a.chaseTargetId).join(","),
    );
    let maxAssault = 0;
    stepFor(sim, 60_000, () => {
      if (sim.state.armies[foe.id]) maxAssault = Math.max(maxAssault, escorts.filter((a) => a.engagedId === foe.id).length);
    });
    check("la suite frappe l'ennemi de concert", maxAssault >= 2, `${maxAssault} régiment(s) au contact`);
    check("la cible tombe", !sim.state.armies[foe.id]);
    check("la garnison n'a pas quitté le château", guards.every((a, i) => Math.hypot(a.x - posts[i][0], a.z - posts[i][1]) < 0.01 && !a.chaseTargetId));
    stepFor(sim, 30_000);
    check(
      "l'ennemi abattu, la suite se remet en formation",
      escorts.every((a) => !a.chaseTargetId && !a.siegeTargetId && dist(a, hero) < 40),
      escorts.map((a) => dist(a, hero).toFixed(0)).join(","),
    );

    // Mêlée sans charge : dès que le Seigneur frappe, sa suite le rejoint sur la même cible.
    const [foe2] = armiesOf(sim, aiLordId("south"));
    sim.debugPlaceArmy(foe2.id, hero.x, hero.z + 4);
    stepFor(sim, 2100);
    check("mêlée du Seigneur : la suite se porte sur son adversaire", hero.engagedId === foe2.id && escorts.every((a) => a.chaseTargetId === foe2.id), hero.engagedId);
  }

  // Assaut d'un château : le Seigneur et sa suite sapent les mêmes remparts.
  {
    const sim = setup(3);
    sim.handleCommand("p1", { type: "callEscort" });
    const west = SEATS.west;
    for (const army of armiesOf(sim, aiLordId("west"))) sim.debugPlaceArmy(army.id, west.x + 20, west.z + 150);
    const hero = sim.state.heroes.p1;
    const guards = rolesOf(sim, "garrison");
    const posts = guards.map((a) => [a.x, a.z] as Point);
    sim.debugPlaceHero("p1", west.x + 60, west.z - 20);
    const escorts = rolesOf(sim, "escort");
    escorts.forEach((a, i) => sim.debugPlaceArmy(a.id, west.x + 80, west.z - 30 + i * 10));
    sim.handleCommand("p1", { type: "heroCharge", targetId: castleTargetId("west") });
    stepFor(sim, 1100);
    check("la suite assiège le château attaqué par le Seigneur", escorts.length > 0 && escorts.every((a) => a.siegeTargetId === "west"));
    stepFor(sim, 25_000);
    check(
      "le Seigneur mène l'assaut au pied des remparts",
      hero.engagedId === castleTargetId("west") && dist(hero, west) <= 26 && sim.state.castles.west.besieged && sim.state.castles.west.hp < CASTLE_MAX_HP,
      `PV ${sim.state.castles.west.hp.toFixed(0)}, à ${dist(hero, west).toFixed(1)} des murs`,
    );
    check("la garnison du château d'origine ne bouge pas", guards.every((a, i) => Math.hypot(a.x - posts[i][0], a.z - posts[i][1]) < 0.01));
    // Le joueur reprend la main et s'éloigne des murs : la charge est abandonnée, il ne revient pas de lui-même.
    const awayCommand = parseCommand({ type: "heroSteer", dx: hero.x - west.x, dz: hero.z - west.z })!;
    for (let t = 0; t < 8_000; t += 500) {
      sim.handleCommand("p1", awayCommand);
      stepFor(sim, 500);
    }
    sim.handleCommand("p1", { type: "heroSteer", dx: 0, dz: 0 });
    stepFor(sim, 3_000);
    check("reprendre la main au clavier interrompt la charge", hero.engagedId === "" && !hero.moving && dist(hero, west) > 40, `à ${dist(hero, west).toFixed(0)} des murs`);
  }

  // Renvoyer la suite au château, ou la perdre avec le Seigneur.
  {
    const sim = setup(5);
    sim.handleCommand("p1", { type: "callEscort" });
    const [spotX, spotZ] = openLand();
    sim.debugPlaceHero("p1", spotX, spotZ);
    const escorts = rolesOf(sim, "escort");
    escorts.forEach((a, i) => sim.debugPlaceArmy(a.id, spotX + i * 10, spotZ - 20));
    sim.handleCommand("p1", { type: "dismissEscort" });
    check("« renvoyer au château » : plus personne en escorte", rolesOf(sim, "escort").length === 0 && escorts.every((a) => a.role === "garrison" && a.moving));
    stepFor(sim, 120_000);
    const seat = SEATS.north;
    const placed = escorts.every((a) => dist(a, seat) < 90 && !a.moving);
    let apart = true;
    for (const a of escorts) for (const b of escorts) if (a !== b && dist(a, b) < 4) apart = false;
    check("la suite regagne des postes distincts devant le château", placed && apart, escorts.map((a) => dist(a, seat).toFixed(0)).join(","));

    // Le Seigneur tombe : la suite est dissoute.
    const doomed = setup(3);
    doomed.handleCommand("p1", { type: "callEscort" });
    const [px, pz] = openLand();
    doomed.debugPlaceHero("p1", px, pz);
    for (const a of rolesOf(doomed, "escort")) doomed.debugPlaceArmy(a.id, px + 120, pz);
    const lone = doomed.state.heroes.p1;
    lone.hp = 0.2;
    const killers = armiesOf(doomed, aiLordId("crown"));
    killers.forEach((a) => doomed.debugPlaceArmy(a.id, px + 2, pz + 2));
    const events = run(doomed, 30_000, (e) => e.type === "heroFallen");
    check("à la mort du Seigneur, la suite regagne le château", events.some((e) => e.type === "heroFallen") && rolesOf(doomed, "escort").length === 0);
  }

  // Garnison : elle ne sort que pour un ennemi qui approche des murs, puis rentre au poste.
  {
    const sim = setup(3);
    const seat = SEATS.north;
    const [fx, fz] = seatFacing("north");
    const guards = armiesOf(sim, "p1");
    const homes = guards.map((a) => [a.x, a.z] as Point);
    const [near, away] = armiesOf(sim, aiLordId("crown"));
    // Hors de portée : à 130 pas du château, l'ennemi est ignoré.
    sim.debugPlaceArmy(away.id, seat.x + fx * 130, seat.z + fz * 130);
    sim.debugPlaceArmy(near.id, 150, 130);
    stepFor(sim, 8_000);
    check("un ennemi lointain n'attire pas la garnison", guards.every((a) => !a.chaseTargetId && !a.moving), String(Math.round(GARRISON_LEASH_RADIUS)));

    // Dans le rayon d'approche : sortie, victoire, retour.
    sim.debugPlaceArmy(away.id, 150, 120);
    const intruder: Point = [seat.x + fx * 60 + fz * 24, seat.z + fz * 60 - fx * 24];
    sim.debugPlaceArmy(near.id, ...intruder);
    check("l'intrus est bien dans le rayon d'approche des murs", Math.hypot(intruder[0] - seat.x, intruder[1] - seat.z) < GARRISON_ENGAGE_RADIUS);
    // Immobile à son poste (comme les ralliements d'un château voisin), il n'est pas une menace : la garnison reste.
    stepFor(sim, 8_000);
    check("un régiment ennemi posté sans bouger n'attire pas la garnison", guards.every((a) => !a.chaseTargetId && !a.moving));
    // Il marche sur le château : la garnison sort.
    // (les commandes des Seigneurs IA ne passent pas par handleCommand : on donne l'ordre comme le fait l'IA.)
    (sim as unknown as { orderSiege(army: typeof near, castleId: string, silent: boolean): boolean }).orderSiege(near, "north", true);
    let sallied = 0;
    stepFor(sim, 90_000, () => {
      if (sim.state.armies[near.id]) sallied = Math.max(sallied, guards.filter((a) => a.chaseTargetId === near.id).length);
    });
    check("la garnison sort au-devant de l'ennemi qui approche", sallied >= 1 && !sim.state.armies[near.id], `${sallied} régiment(s) sortis`);
    stepFor(sim, 40_000);
    check(
      "l'ennemi écarté, chaque régiment regagne son poste",
      guards.every((a, i) => Math.hypot(a.x - homes[i][0], a.z - homes[i][1]) < 3 && !a.moving && !a.chaseTargetId),
      guards.map((a, i) => Math.hypot(a.x - homes[i][0], a.z - homes[i][1]).toFixed(1)).join(","),
    );
  }
}

/* ---------------- 10 bis. Port-Aurore : la garnison ne court pas chez le voisin ---------------- */
{
  // Au centre de la carte, les ralliements de Brisemer sont à ~80 m des murs : la garnison les ignorait mal.
  const sim = new WorldSim({ allowTimeScale: true });
  sim.addPlayer("p1", houseFor("crown"));
  sim.handleCommand("p1", { type: "recruit", unit: "infantry" });
  sim.handleCommand("p1", { type: "recruit", unit: "archer" });
  const before = armiesOf(sim, "p1").reduce((sum, a) => sum + a.count, 0);
  sim.state.timeScale = 10;
  run(sim, 240_000);
  const after = armiesOf(sim, "p1").reduce((sum, a) => sum + a.count, 0);
  check("Port-Aurore : la garnison garde tous ses soldats pendant la grâce", after === before && armiesOf(sim, "p1").length === 3, `${before} → ${after}`);
}

/* ---------------- 11. Combat d'action du Seigneur ---------------- */
{
  const stepFor = (sim: WorldSim, ms: number) => {
    const events: WorldEvent[] = [];
    for (let t = 0; t < ms; t += 50) {
      sim.step(50);
      events.push(...sim.drainEvents());
    }
    return events;
  };
  const openLand = (sim: WorldSim): Point => {
    const foe = Object.values(sim.state.armies).find((a) => a.ownerId === aiLordId("crown"));
    if (!foe) throw new Error("aucune clairière");
    // Le cône à hauteur d'homme fait 9 à 17 m, et le recul de la charge allonge l'écart.
    // La clairière laisse passer l'esquive, l'estocade et la ruée, et arrête le régiment percuté.
    const discsAt = (x: number, z: number) =>
      soldierDiscs([{ x, z, heading: foe.heading, unit: foe.unit, count: foe.count, ownerId: foe.ownerId }], "p1");
    for (let x = -160; x <= 160; x += 10) {
      for (let z = -160; z <= 160; z += 10) {
        if (Object.values(SEATS).some((s) => Math.hypot(s.x - x, s.z - z) < 100)) continue;
        const east = steerHero(x, z, 1, 0, 7, false);
        if (east.x - x < 6.9 || Math.abs(east.z - z) > 0.4) continue;
        const rush = steerHero(x, z, 0, 1, 15.5, false, discsAt(x, z + 18));
        if (rush.z - z < 10) continue;
        const knocked = steerHero(x, z + 18, 0, 1, 2.2, false);
        const thrust = steerHero(x, z + 4, 0, 1, 2.5, false);
        if (knocked.z - rush.z < 6 && thrust.z - (z + 4) > 2) return [x, z];
      }
    }
    throw new Error("aucune clairière");
  };
  /** Le Seigneur seul dans une clairière, face au nord (+Z). Avec `rival`, un second joueur lui fait face à 3 pas. */
  const arena = (rival = false) => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", houseFor("north"));
    if (rival) sim.addPlayer("p2", houseFor("east"));
    const spot = openLand(sim);
    sim.debugPlaceHero("p1", ...spot);
    const hero = sim.state.heroes.p1;
    hero.heading = 0;
    if (rival) {
      sim.debugPlaceHero("p2", spot[0], spot[1] + 3);
      sim.state.heroes.p2.heading = Math.PI;
    }
    sim.drainEvents();
    return { sim, hero, spot, foeHero: sim.state.heroes.p2 };
  };
  const act = (sim: WorldSim, action: string, extra: Record<string, unknown> = {}, who = "p1") => {
    const command = parseCommand({ type: "heroAction", action, ...extra });
    if (command) sim.handleCommand(who, command);
  };
  type Strike = Extract<WorldEvent, { type: "heroStrike" }>;
  const strikesOf = (events: WorldEvent[]) => events.filter((e): e is Strike => e.type === "heroStrike");

  const dodgeCommand = parseCommand({ type: "heroAction", action: "dodge", dx: 3, dz: 4 });
  check(
    "ordres de combat validés côté serveur",
    parseCommand({ type: "heroAction", action: "light" })?.type === "heroAction" &&
      parseCommand({ type: "heroAction", action: "fly" }) === null &&
      parseCommand({ type: "heroAction", action: "light", dx: Number.NaN }) === null &&
      parseCommand({ type: "heroAction", action: "dash", targetId: "x".repeat(100) }) === null &&
      dodgeCommand?.type === "heroAction" &&
      Math.abs(dodgeCommand.dx - 0.6) < 1e-9,
  );

  // Combo : trois frappes distinctes, la troisième plus forte et qui repousse.
  {
    const { sim, spot } = arena();
    const [foe] = armiesOf(sim, aiLordId("crown"));
    sim.debugPlaceArmy(foe.id, spot[0], spot[1] + 4);
    const kinds: string[] = [];
    const damages: number[] = [];
    const pushes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const z0 = foe.z;
      act(sim, "light", { targetId: foe.id });
      const strike = strikesOf(stepFor(sim, 600))[0];
      kinds.push(strike?.strike ?? "?");
      damages.push(strike?.hits.find((h) => h.id === foe.id)?.damage ?? 0);
      pushes.push(foe.z - z0);
    }
    check("combo léger : balayage, revers puis estocade", kinds.join(",") === "light1,light2,light3", kinds.join(","));
    check(
      "estocade : +50 % de dégâts et recul",
      Math.abs(damages[2] / damages[0] - 1.5) < 0.01 && pushes[2] > 2 && pushes[2] > pushes[0] * 2,
      `${damages.map((d) => d.toFixed(2)).join(" / ")} ; recul ${pushes.map((p) => p.toFixed(1)).join(" / ")}`,
    );
    // Un coup dans le vide : le combo repart de zéro.
    sim.debugPlaceArmy(foe.id, spot[0] + 60, spot[1]);
    act(sim, "light");
    stepFor(sim, 600);
    sim.debugPlaceArmy(foe.id, spot[0], spot[1] + 4);
    act(sim, "light", { targetId: foe.id });
    check("un coup manqué remet le combo à zéro", strikesOf(stepFor(sim, 600))[0]?.strike === "light1");
  }

  // Frappe lourde : armé, cône, défense ignorée, endurance.
  {
    const { sim, hero, spot } = arena();
    const [left, right] = armiesOf(sim, aiLordId("crown"));
    sim.debugPlaceArmy(left.id, spot[0] - 3, spot[1] + 5);
    sim.debugPlaceArmy(right.id, spot[0] + 3, spot[1] + 5);
    act(sim, "heavy", { dx: 0, dz: 1 });
    const early = strikesOf(stepFor(sim, 300));
    const late = strikesOf(stepFor(sim, 300));
    const heavy = late.find((s) => s.strike === "heavy");
    check("frappe lourde : l'épée se lève avant de s'abattre", early.length === 0 && !!heavy);
    check(
      "frappe lourde : tout le cône est touché, défense ignorée",
      heavy?.hits.length === 2 && heavy.hits.every((h) => h.damage >= 3 && h.crit),
      heavy?.hits.map((h) => h.damage.toFixed(2)).join(" / "),
    );
    check("frappe lourde : 30 d'endurance", hero.stamina <= 71 && hero.stamina >= 69, hero.stamina.toFixed(1));
    stepFor(sim, 3_000);
    check("l'endurance remonte vite au repos", hero.stamina === 100, hero.stamina.toFixed(1));
    hero.stamina = 10;
    act(sim, "heavy", { dx: 0, dz: 1 });
    check("hors d'haleine : pas de frappe lourde", strikesOf(stepFor(sim, 700)).length === 0);
  }

  // Esquive : ruée, recharge, invulnérabilité.
  {
    const { sim, hero, spot } = arena();
    act(sim, "dodge", { dx: 1, dz: 0 });
    stepFor(sim, 400);
    const moved = hero.x - spot[0];
    check("esquive : bond de côté de 7 pas", moved > 6 && moved < 7.5 && Math.abs(hero.z - spot[1]) < 0.5 && hero.stamina <= 76, `${moved.toFixed(2)} pas`);
    const x0 = hero.x;
    act(sim, "dodge", { dx: 1, dz: 0 });
    stepFor(sim, 400);
    check("esquive : 2,5 s de recharge", hero.x === x0);

    const duel = arena(true);
    act(duel.sim, "heavy", { dx: 0, dz: -1 }, "p2");
    stepFor(duel.sim, 200);
    act(duel.sim, "dodge", { dx: 1, dz: 0 });
    const hp = duel.hero.hp;
    stepFor(duel.sim, 500);
    check("esquive : la frappe lourde ne touche pas", duel.hero.hp === hp, `${(hp - duel.hero.hp).toFixed(1)} PV perdus`);
  }

  // Garde : parade parfaite, coup paré, garde brisée.
  {
    const { sim, hero, foeHero } = arena(true);
    act(sim, "guard");
    act(sim, "light", { dx: 0, dz: -1 }, "p2");
    const events = stepFor(sim, 300);
    const parry = events.find((e): e is Extract<WorldEvent, { type: "heroParry" }> => e.type === "heroParry");
    check(
      "parade parfaite : aucun dégât, l'attaquant est étourdi",
      !!parry && parry.attackerId === "hero:p2" && hero.hp === hero.maxHp && foeHero.pose === "stun" && hero.pose === "parry",
      `${foeHero.pose} / ${hero.pose}`,
    );
    act(sim, "light", { dx: 0, dz: -1 }, "p2");
    check("étourdi : l'attaquant ne peut plus frapper", strikesOf(stepFor(sim, 400)).length === 0);
    stepFor(sim, 1_200);
    act(sim, "guardEnd");

    const late = arena(true);
    act(late.sim, "guard");
    stepFor(late.sim, 600);
    act(late.sim, "light", { dx: 0, dz: -1 }, "p2");
    const blocked = strikesOf(stepFor(late.sim, 300))[0]?.hits[0];
    check(
      "garde tardive : coup paré, dégâts réduits, endurance entamée",
      !!blocked?.blocked && late.hero.hp > late.hero.maxHp - 2 && late.hero.hp < late.hero.maxHp && late.hero.stamina === 90,
      `${(late.hero.maxHp - late.hero.hp).toFixed(2)} PV, endurance ${late.hero.stamina}`,
    );
    stepFor(late.sim, 500);
    act(late.sim, "heavy", { dx: 0, dz: -1 }, "p2");
    stepFor(late.sim, 600);
    check(
      "frappe lourde : la garde est brisée",
      !late.hero.guarding && late.hero.pose === "stagger" && late.hero.hp < late.hero.maxHp - 8,
      `${late.hero.pose}, ${late.hero.hp.toFixed(1)} PV`,
    );
  }

  // Coup de grâce : bond, mort de la cible, soin.
  {
    const { sim, hero, spot } = arena();
    const [weak, fresh] = armiesOf(sim, aiLordId("crown"));
    weak.count = 6;
    sim.debugPlaceArmy(weak.id, spot[0], spot[1] + 10);
    sim.debugPlaceArmy(fresh.id, spot[0] + 40, spot[1]);
    hero.hp = 30;
    act(sim, "execute", { targetId: fresh.id });
    check("coup de grâce refusé sur une cible en pleine forme", strikesOf(stepFor(sim, 100)).length === 0 && sim.state.armies[fresh.id]?.count === fresh.count);
    act(sim, "execute", { targetId: weak.id });
    const events = stepFor(sim, 500);
    const strike = strikesOf(events).find((s) => s.strike === "execute");
    check(
      "coup de grâce : bond sur la cible, coup fatal et critique",
      !!strike?.hits[0]?.crit && !sim.state.armies[weak.id] && Math.hypot(hero.x - spot[0], hero.z - spot[1] - 10) < 4,
      `à ${Math.hypot(hero.x - spot[0], hero.z - spot[1] - 10).toFixed(1)} pas`,
    );
    check("coup de grâce : le Seigneur regagne 15 % de ses PV", Math.abs(hero.hp - 39) < 0.01, hero.hp.toFixed(1));
  }

  // Charge éclair : ruée sur la cible verrouillée, impact à l'arrivée.
  {
    const { sim, hero, spot } = arena();
    const [foe] = armiesOf(sim, aiLordId("crown"));
    sim.debugPlaceArmy(foe.id, spot[0], spot[1] + 18);
    act(sim, "dash", { targetId: foe.id });
    const events = stepFor(sim, 700);
    const impact = strikesOf(events).find((s) => s.strike === "dash");
    check(
      "charge éclair : ruée fulgurante et impact",
      !!impact?.hits.some((h) => h.id === foe.id) && Math.hypot(hero.x - foe.x, hero.z - foe.z) < 6 && hero.stamina <= 81,
      `à ${Math.hypot(hero.x - foe.x, hero.z - foe.z).toFixed(1)} pas`,
    );
  }

  // Lame de Fer-Noir : +15 % sur le combo, rien sur la frappe lourde.
  {
    const { sim, spot } = arena();
    const [foe] = armiesOf(sim, aiLordId("crown"));
    const strikeDamage = (action: "light" | "heavy") => {
      sim.debugPlaceArmy(foe.id, spot[0], spot[1] + 4);
      foe.count = 30;
      act(sim, action, { dx: 0, dz: 1 });
      const damage = strikesOf(stepFor(sim, 700))[0]?.hits[0]?.damage ?? 0;
      stepFor(sim, 2_500);
      return damage;
    };
    const plain = strikeDamage("light");
    const heavyPlain = strikeDamage("heavy");
    sim.state.lords.p1.relics = ["blackIronBlade"];
    const blessed = strikeDamage("light");
    const heavyBlessed = strikeDamage("heavy");
    check(
      "relique Lame de Fer-Noir : +15 % sur le combo seulement",
      plain > 0 && Math.abs(blessed / plain - 1.15) < 1e-6 && Math.abs(heavyBlessed - heavyPlain) < 1e-9,
      `${plain.toFixed(3)} → ${blessed.toFixed(3)}, lourde ${heavyPlain.toFixed(2)} → ${heavyBlessed.toFixed(2)}`,
    );
  }
}

/* ---------------- 12. Scénarios dynamiques : événements de carte, vendetta, duel aux portes ---------------- */
{
  type Internals = {
    captureCastle(castle: (typeof WorldSim.prototype.state.castles)[string], conquerorId: string): void;
  };
  const fresh = () => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", houseFor("north"));
    return sim;
  };
  const kinds = new Set(["caravan", "treasure"]);
  /** Retire les régiments IA envoyés vers l'événement : le test de capture ne dépend plus du hasard. */
  const dropEnvoys = (sim: WorldSim, x: number, z: number) => {
    for (const army of Object.values(sim.state.armies)) {
      if (army.ownerId.startsWith("ai:") && army.moving && Math.hypot(army.targetX - x, army.targetZ - z) < 4) delete sim.state.armies[army.id];
    }
  };

  // Apparition à 4 min, envoi d'un régiment IA, capture après 15 s, rival qui suspend le compte.
  {
    const sim = fresh();
    run(sim, 239_000);
    check("événement de carte : rien avant la 4e minute", Object.keys(sim.state.mapEvents).length === 0);
    const spawn = run(sim, 2_000).find((e) => e.type === "mapEventSpawned");
    const ev = Object.values(sim.state.mapEvents)[0];
    check("événement de carte : il apparaît à 4 min, notifié", !!spawn && !!ev && kinds.has(ev.kind), ev ? `${ev.kind} à ${ev.x.toFixed(0)},${ev.z.toFixed(0)}` : "absent");
    if (ev) {
      const nearestCastle = Math.min(...SEAT_IDS.map((id) => Math.hypot(SEATS[id].x - ev.x, SEATS[id].z - ev.z)));
      check(
        "événement de carte : sur la terre ferme, loin des remparts",
        getNavGrid().isPassable(ev.x, ev.z, false) && nearestCastle >= 55,
        `château le plus proche à ${nearestCastle.toFixed(0)} m`,
      );
      const envoys = Object.values(sim.state.armies).filter((a) => a.ownerId.startsWith("ai:") && a.moving && Math.hypot(a.targetX - ev.x, a.targetZ - ev.z) < 4);
      check("événement de carte : une Maison IA y envoie un régiment", envoys.length === 1, `${envoys.length} régiment(s) en route`);
      dropEnvoys(sim, ev.x, ev.z);

      const p1 = sim.state.lords.p1;
      const [mine] = armiesOf(sim, "p1");
      const [foe] = armiesOf(sim, aiLordId("crown"));
      const gold = p1.resources.gold;
      sim.debugPlaceArmy(mine.id, ev.x - 10, ev.z);
      run(sim, 4_000);
      check("événement de carte : le premier arrivé tient la zone", ev.claimantId === "p1" && ev.progressMs >= 3_000 && !ev.contested, `${ev.progressMs} ms`);

      // Un rival hostile entre dans la zone : le compte est suspendu.
      sim.debugPlaceArmy(foe.id, ev.x + 10, ev.z);
      run(sim, 2_000);
      const frozen = ev.progressMs;
      run(sim, 5_000);
      check("événement de carte : un rival dans la zone suspend le compte", ev.contested && ev.progressMs === frozen && ev.claimantId === "p1", `${ev.progressMs} ms`);

      delete sim.state.armies[foe.id];
      const events = run(sim, 20_000, (e) => e.type === "mapEventClaimed");
      const claimed = events.find((e) => e.type === "mapEventClaimed");
      check(
        "événement de carte : 15 s tenues, le butin est à lui",
        claimed?.type === "mapEventClaimed" &&
          claimed.lordId === "p1" &&
          Object.keys(sim.state.mapEvents).length === 0 &&
          p1.resources.gold - gold >= ev.gold &&
          claimed.gold === ev.gold,
        `+${(p1.resources.gold - gold).toFixed(0)} Or`,
      );
    }
  }

  // Sans preneur, l'événement s'évanouit avant le suivant ; son avatar compte aussi comme présence.
  {
    const sim = fresh();
    sim.state.gameTimeMs = 479_000;
    run(sim, 1_000);
    const ev = Object.values(sim.state.mapEvents)[0];
    check("événement de carte : le suivant apparaît 4 min plus tard", !!ev && ev.spawnedMs === 480_000);
    if (ev) {
      const hero = sim.state.heroes.p1;
      hero.x = ev.x;
      hero.z = ev.z;
      hero.moving = false;
      run(sim, 5_000);
      check("événement de carte : l'avatar du Seigneur compte comme présence", ev.claimantId === "p1" && ev.progressMs >= 4_000, `${ev.progressMs} ms`);
      hero.x = SEATS.north.x;
      hero.z = SEATS.north.z + 20;
      run(sim, 2_000);
      check("événement de carte : quitter la zone remet le compte à zéro", ev.claimantId === "" && ev.progressMs === 0);
      const events = run(sim, 190_000);
      check(
        "événement de carte : sans preneur, il s'évanouit avant le suivant",
        events.some((e) => e.type === "mapEventExpired") && Object.keys(sim.state.mapEvents).length === 0,
      );
    }
  }

  // Vendetta : le Seigneur du joueur est abattu.
  {
    const sim = fresh();
    const [x, z] = [SEATS.north.x + 60, SEATS.north.z + 60];
    sim.debugPlaceHero("p1", x, z);
    const hero = sim.state.heroes.p1;
    hero.hp = 0.2;
    armiesOf(sim, aiLordId("crown")).forEach((a) => sim.debugPlaceArmy(a.id, x + 2, z + 2));
    const events = run(sim, 30_000, (e) => e.type === "heroFallen");
    const sworn = events.find((e) => e.type === "vendettaSworn");
    check(
      "vendetta : le meurtrier du Seigneur devient Ennemi Juré",
      sim.state.lords.p1.swornEnemyId === aiLordId("crown") && sworn?.type === "vendettaSworn" && sworn.cause === "hero",
      sim.state.lords.p1.swornEnemyId,
    );
  }

  // Vendetta : château pris, château repris.
  {
    const sim = fresh();
    const internals = sim as unknown as Internals;
    const p1 = sim.state.lords.p1;
    internals.captureCastle(sim.state.castles.north, aiLordId("east"));
    sim.drainEvents();
    check("vendetta : celui qui prend le château devient Ennemi Juré", p1.swornEnemyId === aiLordId("east") && p1.swornCastleId === "north");
    const before = { ...p1.resources };
    internals.captureCastle(sim.state.castles.north, "p1");
    const avenged = sim.drainEvents().find((e) => e.type === "vendettaAvenged");
    check(
      "vendetta : reprendre le château venge : +250 Or, +30 Influence",
      avenged?.type === "vendettaAvenged" &&
        avenged.how === "castle" &&
        p1.resources.gold - before.gold === 250 &&
        p1.resources.influence - before.influence === 30 &&
        p1.swornEnemyId === "",
      `${(p1.resources.gold - before.gold).toFixed(0)} Or, ${(p1.resources.influence - before.influence).toFixed(0)} Influence`,
    );
  }

  // Vendetta : anéantir la Maison de l'Ennemi Juré.
  {
    const sim = fresh();
    const internals = sim as unknown as Internals;
    sim.state.lords.p1.swornEnemyId = aiLordId("east");
    internals.captureCastle(sim.state.castles.east, "p1");
    const avenged = sim.drainEvents().find((e) => e.type === "vendettaAvenged");
    check("vendetta : anéantir la Maison de l'Ennemi Juré le venge", avenged?.type === "vendettaAvenged" && avenged.how === "defeat" && !sim.state.lords[aiLordId("east")]);
  }

  // Duel devant les portes : le Seigneur terrasse Warrok, la garnison perd 30 % de ses PV ; vengeance en duel.
  {
    const sim = fresh();
    const p1 = sim.state.lords.p1;
    p1.swornEnemyId = aiLordId("east");
    const challenger = sim.state.heroes.p1;
    const warrok = sim.state.heroes[aiLordId("east")];
    const castle = sim.state.castles.east;
    const [fx, fz] = seatFacing("east");
    const spot = getNavGrid().nearestPassable(warrok.x + fx * 40, warrok.z + fz * 40, false) as Point;
    const duel = (hp: number) => {
      challenger.hp = challenger.maxHp;
      challenger.x = spot[0];
      challenger.z = spot[1];
      challenger.targetX = spot[0];
      challenger.targetZ = spot[1];
      challenger.moving = false;
      warrok.hp = hp;
      return run(sim, 40_000, (e) => e.type === "heroFallen" && e.lordId === aiLordId("east"));
    };
    const before = { ...p1.resources };
    const first = duel(3);
    const won = first.find((e) => e.type === "siegeDuelWon");
    check(
      "duel aux portes : la garnison perd 30 % de ses PV",
      won?.type === "siegeDuelWon" && Math.abs(won.damage - castle.maxHp * 0.3) < 1e-6 && castle.hp <= castle.maxHp * 0.71 && won.castleId === "east",
      `${castle.hp.toFixed(0)}/${castle.maxHp}`,
    );
    const relic = first.find((e) => e.type === "relicFound");
    check(
      "duel aux portes : le vainqueur ramasse une relique",
      relic?.type === "relicFound" && relic.lordId === "p1" && relic.source === "duel" && p1.relics.length === 1 && p1.relics[0] === relic.relic,
      p1.relics.join(", "),
    );
    const avenged = first.find((e) => e.type === "vendettaAvenged");
    check(
      "vendetta : abattre l'Ennemi Juré en duel venge (+250 Or, +30 Influence)",
      avenged?.type === "vendettaAvenged" && avenged.how === "duel" && p1.resources.gold - before.gold >= 250 && p1.resources.influence - before.influence >= 30 && p1.swornEnemyId === "",
    );

    // Délai de repos : un second duel gagné peu après n'ôte plus rien.
    run(sim, 25_000);
    const hpAfterFirst = castle.hp;
    const second = duel(3);
    check(
      "duel aux portes : pas de second malus pendant le délai de repos",
      second.some((e) => e.type === "heroFallen") && !second.some((e) => e.type === "siegeDuelWon") && castle.hp >= hpAfterFirst,
    );
  }
}

/* ---------------- 13. Fin de partie : améliorations du château, Assaut Final, reliques ---------------- */
{
  type Internals = {
    captureCastle(castle: (typeof WorldSim.prototype.state.castles)[string], conquerorId: string): void;
    spawnArmy(ownerId: string, unit: "infantry" | "archer" | "cavalry"): void;
    launchOffensive(lord: Lord, idle: Army[], target: { kind: "castle"; id: SeatId; lordId: string }): void;
    damageHero(target: Hero, damage: number, killerId: string, attackerId: string, breaksGuard: boolean, react: boolean, lethal?: boolean): unknown;
  };
  const nav = getNavGrid();
  const fresh = () => {
    const sim = new WorldSim({ allowTimeScale: true });
    sim.addPlayer("p1", houseFor("north"));
    sim.drainEvents();
    return sim;
  };
  /** Terre ferme à plus de 110 m de tout château : ni garnison ni aura de Seigneur. */
  const farLand = (): Point => {
    for (let x = -160; x <= 160; x += 10) {
      for (let z = -160; z <= 160; z += 10) {
        if (Object.values(SEATS).some((s) => Math.hypot(s.x - x, s.z - z) < 110)) continue;
        if (nav.isPassable(x, z, false) && nav.isPassable(x + 6, z, false)) return [x, z];
      }
    }
    throw new Error("aucune terre libre");
  };

  check(
    "améliorations et renforts validés côté serveur",
    parseCommand({ type: "buyUpgrade", upgrade: "forge" })?.type === "buyUpgrade" &&
      parseCommand({ type: "buyUpgrade", upgrade: "catapult" }) === null &&
      parseCommand({ type: "reinforce", armyId: "a1" })?.type === "reinforce" &&
      parseCommand({ type: "reinforce", armyId: "" }) === null,
  );

  // Remparts : PV max +25 % par niveau, gain immédiat, plafond au niveau 3, coût prélevé.
  {
    const sim = fresh();
    const p1 = sim.state.lords.p1;
    const castle = sim.state.castles.north;
    p1.resources = { gold: 3_000, food: 500, steel: 1_000, influence: 0 };
    castle.hp = 1_000;
    sim.handleCommand("p1", { type: "buyUpgrade", upgrade: "walls" });
    check(
      "remparts I : PV max 1500, les 300 PV gagnés s'ajoutent aussitôt, coût prélevé",
      p1.upgrades.walls === 1 && castle.maxHp === 1_500 && castle.hp === 1_300 && p1.resources.gold === 2_700 && p1.resources.steel === 900,
      `${castle.hp}/${castle.maxHp}, ${p1.resources.gold} Or`,
    );
    sim.handleCommand("p1", { type: "buyUpgrade", upgrade: "walls" });
    sim.handleCommand("p1", { type: "buyUpgrade", upgrade: "walls" });
    const gold = p1.resources.gold;
    sim.handleCommand("p1", { type: "buyUpgrade", upgrade: "walls" });
    check("remparts : plafond au niveau 3 (PV max 2100)", p1.upgrades.walls === 3 && castle.maxHp === 2_100 && p1.resources.gold === gold, `${castle.maxHp}`);
    const bought = sim.drainEvents().filter((e) => e.type === "upgradeBought");
    check("remparts : chaque achat est annoncé", bought.length === 3);

    p1.resources.gold = 10;
    sim.handleCommand("p1", { type: "buyUpgrade", upgrade: "forge" });
    check("forge refusée sans l'Or nécessaire", p1.upgrades.forge === 0 && sim.drainEvents().some((e) => e.type === "notice" && e.tone === "error"));

    // Un château conquis prend les remparts de son nouveau maître.
    (sim as unknown as Internals).captureCastle(sim.state.castles.crown, "p1");
    check("château conquis : PV max selon les remparts du vainqueur", sim.state.castles.crown.maxHp === 2_100 && Math.abs(sim.state.castles.crown.hp - 2_100 * 0.35) < 1e-6);
    castle.hp = 2_000;
    sim.step(1000);
    check("remparts III : 13 PV réparés par tick (4 sans remparts)", Math.abs(castle.hp - 2_013) < 1e-6, castle.hp.toFixed(1));
  }

  // Forge : +10 % d'attaque par niveau pour les régiments, rien pour le Seigneur.
  {
    const spot = farLand();
    const lossWith = (forge: number) => {
      const sim = fresh();
      sim.state.lords.p1.upgrades.forge = forge;
      const [mine] = armiesOf(sim, "p1");
      const [foe] = armiesOf(sim, aiLordId("crown")).filter((a) => a.unit === "infantry");
      sim.debugPlaceArmy(mine.id, spot[0], spot[1]);
      sim.debugPlaceArmy(foe.id, spot[0] + 6, spot[1]);
      const before = foe.count;
      sim.step(1000);
      return before - foe.count;
    };
    const plain = lossWith(0);
    const forged = lossWith(3);
    check("forge III : +30 % de soldats ennemis abattus", plain > 0 && Math.abs(forged / plain - 1.3) < 1e-6, `${plain.toFixed(3)} → ${forged.toFixed(3)}`);
  }

  // Renforts : régiment complété contre Or et Vivres, moins cher avec la caserne, refusé au combat.
  {
    const sim = fresh();
    const p1 = sim.state.lords.p1;
    p1.resources = { gold: 1_000, food: 1_000, steel: 0, influence: 0 };
    const [army] = armiesOf(sim, "p1");
    army.count = 10;
    const cost = reinforceCost("infantry", 10, 0);
    sim.handleCommand("p1", { type: "reinforce", armyId: army.id });
    check(
      "renforts : 20 soldats rendus, Or et Vivres prélevés",
      army.count === 30 && cost.gold === 54 && cost.food === 40 && p1.resources.gold === 946 && p1.resources.food === 960,
      `${cost.gold} Or, ${cost.food} Vivres`,
    );
    const discounted = reinforceCost("infantry", 10, 3);
    check("renforts III : −45 %", discounted.gold === Math.ceil(20 * (20 / 30) * 4 * 0.55), `${discounted.gold} Or`);
    army.count = 10;
    army.fighting = true;
    sim.handleCommand("p1", { type: "reinforce", armyId: army.id });
    check("renforts refusés à un régiment au combat", army.count === 10 && p1.resources.gold === 946);
    army.fighting = false;
    army.count = 30;
    sim.handleCommand("p1", { type: "reinforce", armyId: army.id });
    check("renforts inutiles sur un régiment complet", p1.resources.gold === 946);
  }

  // Assaut Final : annonce à 25 min, entretien doublé, sièges +50 %, vagues IA sans plafond.
  {
    const sim = fresh();
    rich(sim, "p1");
    const p1 = sim.state.lords.p1;
    const west = SEATS.west;
    const castle = sim.state.castles.west;
    const [army] = armiesOf(sim, "p1");
    const camp = nav.nearestPassable(west.x + 25, west.z, false) as Point;
    const clear = () => {
      for (const a of armiesOf(sim, aiLordId("west"))) delete sim.state.armies[a.id];
      sim.debugPlaceHero(aiLordId("west"), west.x + 150, west.z + 150);
    };
    sim.state.gameTimeMs = SUDDEN_DEATH_MS - 5_000;
    sim.debugPlaceHero("p1", SEATS.north.x, SEATS.north.z + 30);
    sim.debugPlaceArmy(army.id, camp[0], camp[1]);
    sim.handleCommand("p1", { type: "siege", armyId: army.id, castleId: "west" });
    const tickLoss = () => {
      clear();
      const hp = castle.hp;
      sim.step(1000);
      return hp - castle.hp;
    };
    tickLoss();
    const before = tickLoss();
    check("avant 25 min : pas d'Assaut Final", !sim.drainEvents().some((e) => e.type === "suddenDeath"));

    const food = p1.resources.food;
    const upkeep = getUpkeepPerTick(armiesOf(sim, "p1"));
    sim.state.gameTimeMs = SUDDEN_DEATH_MS - 1;
    const after = tickLoss();
    const events = sim.drainEvents();
    const production = getProductionPerTick(p1.house, getSeasonState(SUDDEN_DEATH_MS).season, castlesOf(sim.state.castles, "p1").length);
    check("à 25 min : l'Assaut Final est annoncé une fois", events.filter((e) => e.type === "suddenDeath").length === 1);
    check("Assaut Final : sièges +50 %", before > 0 && Math.abs(after / before - 1.5) < 0.02, `${before.toFixed(2)} → ${after.toFixed(2)} PV/tick`);
    check(
      "Assaut Final : entretien en Vivres doublé",
      Math.abs(p1.resources.food - food - (production.food - 2 * upkeep)) < 1e-6,
      `${(p1.resources.food - food).toFixed(3)} Vivres/tick`,
    );
    sim.step(3_000);
    check("Assaut Final : pas de seconde annonce", !sim.drainEvents().some((e) => e.type === "suddenDeath"));
  }
  {
    const launched = (gameTimeMs: number) => {
      const sim = fresh();
      const internals = sim as unknown as Internals;
      const crown = sim.state.lords[aiLordId("crown")];
      for (let i = 0; i < 4; i++) internals.spawnArmy(crown.id, "infantry");
      sim.state.gameTimeMs = gameTimeMs;
      internals.launchOffensive(crown, armiesOf(sim, crown.id), { kind: "castle", id: "north", lordId: "p1" });
      return armiesOf(sim, crown.id).filter((a) => a.siegeTargetId === "north").length;
    };
    const capped = launched(SUDDEN_DEATH_MS - 60_000);
    const unleashed = launched(SUDDEN_DEATH_MS);
    check("vagues IA : 3 régiments au plus, puis tous sauf la garnison à l'Assaut Final", capped === 3 && unleashed === 5, `${capped} puis ${unleashed}`);
  }

  // Reliques : Trésor Contesté, Cor de Guerre, Cape du Nord.
  {
    const sim = fresh();
    const p1 = sim.state.lords.p1;
    const [army] = armiesOf(sim, "p1");
    sim.state.mapEvents.evt999 = {
      id: "evt999",
      kind: "treasure",
      x: army.x,
      z: army.z,
      radius: 16,
      gold: 300,
      food: 60,
      steel: 200,
      spawnedMs: 0,
      expiresMs: 600_000,
      claimantId: "p1",
      progressMs: 13_000,
      contested: false,
    };
    const events = run(sim, 4_000, (e) => e.type === "relicFound");
    const found = events.find((e) => e.type === "relicFound");
    check(
      "Trésor Contesté : le Seigneur y trouve une relique",
      found?.type === "relicFound" && found.source === "treasure" && p1.relics.length === 1,
      p1.relics.join(", "),
    );

    rich(sim, "p1");
    for (let i = 0; i < 6; i++) sim.handleCommand("p1", { type: "recruit", unit: "infantry" });
    p1.relics = ["warHorn"];
    sim.handleCommand("p1", { type: "callEscort" });
    check(
      "Cor de Guerre : la suite compte 5 régiments",
      maxEscortArmies(p1) === 5 && armiesOf(sim, "p1").filter((a) => a.role === "escort").length === 5,
      `${armiesOf(sim, "p1").filter((a) => a.role === "escort").length}`,
    );

    const hero = sim.state.heroes.p1;
    const internals = sim as unknown as Internals;
    p1.relics = ["northCloak"];
    hero.hp = 50;
    internals.damageHero(hero, 10, aiLordId("crown"), "", false, false);
    check("Cape du Nord : −20 % de dégâts reçus", Math.abs(hero.hp - 42) < 1e-9, hero.hp.toFixed(1));
    internals.damageHero(hero, hero.hp, aiLordId("crown"), "", true, false, true);
    check("Cape du Nord : le coup de grâce reste fatal", !hero.alive);
  }
}

console.log(failures === 0 ? "\nTous les scénarios passent." : `\n${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
