import {
  aiLordId,
  CASTLE_MAX_HP,
  castlesOf,
  getNavGrid,
  getDilemma,
  getProductionPerTick,
  getUnitCost,
  getWorldTerrain,
  lordAuraCovers,
  pactInfluenceCost,
  parseCommand,
  PRESET_HOUSES,
  RIVERS,
  riversFrozen,
  sanitizeHouse,
  SEATS,
  WorldSim,
  type House,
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
  sim.handleCommand("p1", { type: "proposePact", targetId: aiLordId("crown") });
  const treaty = Object.values(sim.state.treaties)[0];
  sim.handleCommand("p1", { type: "betray", treatyId: treaty.id });
  check("le joueur est Parjure", sim.state.lords.p1.oathbreakerUntilMs > sim.state.gameTimeMs);

  sim.state.timeScale = 10;
  const events = run(sim, 200_000);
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
  check("les seigneurs IA n'ont pas d'avatar", Object.keys(sim.state.heroes).join() === "p1");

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
  for (const army of armiesOf(s, "p1")) s.debugPlaceArmy(army.id, SEATS.north.x, SEATS.north.z + 60);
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

console.log(failures === 0 ? "\nTous les scénarios passent." : `\n${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
