import {
  aiLordId,
  CASTLE_MAX_HP,
  castlesOf,
  getNavGrid,
  getProductionPerTick,
  getUnitCost,
  getWorldTerrain,
  PRESET_HOUSES,
  RIVERS,
  riversFrozen,
  SEATS,
  WorldSim,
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

console.log(failures === 0 ? "\nTous les scénarios passent." : `\n${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
