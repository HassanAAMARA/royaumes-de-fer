import { hasTrait, LORD_TRAITS, type LordProfile, type LordTraitId } from "./lord";
import { RESOURCE_IDS, RESOURCES, type ResourceAmounts } from "./resources";
import { UNITS, type UnitType } from "./units";

/** Délai entre deux réunions du Conseil Restreint (temps de jeu). */
export const COUNCIL_MIN_INTERVAL_MS = 120_000;
export const COUNCIL_MAX_INTERVAL_MS = 180_000;
/** Sans décision dans ce délai, le Conseil se disperse. */
export const COUNCIL_TTL_MS = 60_000;

/** Tension : le peuple gronde, la production chute. */
export const UNREST_PRODUCTION_MALUS = 0.25;
/** Ferveur : les troupes se battent avec ardeur. */
export const FERVOR_ATTACK_BONUS = 0.1;

export interface CouncilEffect {
  /** Gains (positifs) et coûts (négatifs). */
  resources?: Partial<ResourceAmounts>;
  /** Tension accrue pendant cette durée. */
  unrestMs?: number;
  /** Ferveur des troupes pendant cette durée. */
  fervorMs?: number;
  /** Régiment rallié gratuitement (dans la limite de l'ost). */
  recruit?: UnitType;
}

export interface CouncilChoice {
  label: string;
  effect: CouncilEffect;
  /** Supplément accordé si le Seigneur possède ce trait. */
  traitBonus?: { trait: LordTraitId; effect: CouncilEffect };
}

export interface CouncilDilemma {
  id: string;
  title: string;
  /** `{lord}` est remplacé par le nom du Seigneur. */
  text: string;
  /** Traits qui rendent ce dilemme plus fréquent. */
  traits: LordTraitId[];
  choices: [CouncilChoice, CouncilChoice];
}

export const COUNCIL_DILEMMAS: readonly CouncilDilemma[] = [
  {
    id: "spy",
    title: "L'espion capturé",
    text: "Un éclaireur a capturé un espion ennemi rôdant près des écuries. Il attend votre jugement, {lord}, enchaîné dans la cour.",
    traits: ["ruthless", "charismatic"],
    choices: [
      {
        label: "L'exécuter publiquement",
        effect: { resources: { influence: 15 }, unrestMs: 60_000 },
        traitBonus: { trait: "ruthless", effect: { resources: { influence: 10 } } },
      },
      {
        label: "Le soudoyer pour voler des plans",
        effect: { resources: { steel: 80, gold: -50 } },
        traitBonus: { trait: "charismatic", effect: { resources: { steel: 30 } } },
      },
    ],
  },
  {
    id: "granary",
    title: "Les greniers du voisin",
    text: "Les marchands d'une ville franche ont les greniers pleins, mais réclament un prix de famine. Votre intendant attend vos ordres.",
    traits: ["steward"],
    choices: [
      {
        label: "Acheter leur grain au prix fort",
        effect: { resources: { gold: -60, food: 150 } },
        traitBonus: { trait: "steward", effect: { resources: { food: 60 } } },
      },
      {
        label: "Réquisitionner les greniers",
        effect: { resources: { food: 110 }, unrestMs: 90_000 },
      },
    ],
  },
  {
    id: "tournament",
    title: "Le grand tournoi",
    text: "Les chevaliers du royaume réclament des joutes en l'honneur de {lord}. Les bannières des Maisons rivales viendraient y parader.",
    traits: ["charismatic"],
    choices: [
      {
        label: "Organiser un tournoi fastueux",
        effect: { resources: { gold: -80, influence: 20 }, fervorMs: 90_000 },
        traitBonus: { trait: "charismatic", effect: { resources: { influence: 10 } } },
      },
      {
        label: "Taxer les joutes clandestines",
        effect: { resources: { gold: 70 }, unrestMs: 60_000 },
      },
    ],
  },
  {
    id: "deserters",
    title: "Les lances sans bannière",
    text: "Une compagnie de déserteurs d'une Maison rivale campe à vos portes et offre ses lances contre une solde.",
    traits: ["strategist", "ruthless"],
    choices: [
      {
        label: "Les enrôler dans votre ost",
        effect: { resources: { gold: -40 }, recruit: "infantry" },
        traitBonus: { trait: "strategist", effect: { fervorMs: 60_000 } },
      },
      {
        label: "Les pendre pour l'exemple",
        effect: { resources: { influence: 10 }, fervorMs: 45_000 },
        traitBonus: { trait: "ruthless", effect: { resources: { influence: 8 } } },
      },
    ],
  },
  {
    id: "forges",
    title: "La grève des forges",
    text: "Les forgerons de la ville basse ont éteint leurs fourneaux : sans charbon, plus une lame ne sortira de l'enclume.",
    traits: ["steward", "ruthless"],
    choices: [
      {
        label: "Financer le charbon",
        effect: { resources: { gold: -70, steel: 120 } },
        traitBonus: { trait: "steward", effect: { resources: { steel: 40 } } },
      },
      {
        label: "Les faire travailler sous le fouet",
        effect: { resources: { steel: 70 }, unrestMs: 75_000 },
      },
    ],
  },
  {
    id: "envoy",
    title: "L'émissaire d'outre-mer",
    text: "Un émissaire des cités marchandes propose un accord commercial, à condition que {lord} lui accorde une audience publique.",
    traits: ["charismatic", "steward"],
    choices: [
      {
        label: "Signer l'accord commercial",
        effect: { resources: { gold: 100, influence: -5 } },
        traitBonus: { trait: "charismatic", effect: { resources: { gold: 50 } } },
      },
      {
        label: "Exiger un tribut",
        effect: { resources: { gold: 40, influence: 10 }, unrestMs: 45_000 },
      },
    ],
  },
  {
    id: "brigands",
    title: "Les brigands du col",
    text: "Des brigands rançonnent les caravanes sur la route du col. Les marchands menacent de ne plus commercer avec vos terres.",
    traits: ["strategist"],
    choices: [
      {
        label: "Les traquer et saisir leur butin",
        effect: { resources: { food: -30, gold: 60 } },
        traitBonus: { trait: "strategist", effect: { resources: { gold: 40 } } },
      },
      {
        label: "Les prendre à votre solde",
        effect: { resources: { gold: -50 }, recruit: "archer" },
      },
    ],
  },
  {
    id: "harvest",
    title: "La fête des moissons",
    text: "La récolte est rentrée. Le peuple attend que {lord} ouvre les greniers pour la fête des moissons, comme le veut la coutume.",
    traits: ["steward", "charismatic"],
    choices: [
      {
        label: "Offrir un festin au peuple",
        effect: { resources: { food: -100, influence: 15 }, fervorMs: 60_000 },
        traitBonus: { trait: "steward", effect: { resources: { food: 50 } } },
      },
      {
        label: "Taxer la récolte",
        effect: { resources: { gold: 80 }, unrestMs: 90_000 },
      },
    ],
  },
];

export function getDilemma(id: string): CouncilDilemma | undefined {
  return COUNCIL_DILEMMAS.find((d) => d.id === id);
}

export function councilText(dilemma: CouncilDilemma, lordName: string) {
  return dilemma.text.split("{lord}").join(lordName);
}

function mergeEffects(a: CouncilEffect, b: CouncilEffect): CouncilEffect {
  const resources: Partial<ResourceAmounts> = { ...a.resources };
  for (const id of RESOURCE_IDS) {
    const extra = b.resources?.[id];
    if (extra !== undefined) resources[id] = (resources[id] ?? 0) + extra;
  }
  return {
    resources,
    unrestMs: (a.unrestMs ?? 0) + (b.unrestMs ?? 0) || undefined,
    fervorMs: (a.fervorMs ?? 0) + (b.fervorMs ?? 0) || undefined,
    recruit: a.recruit ?? b.recruit,
  };
}

/** Effet final d'un choix pour ce Seigneur (supplément de trait compris). */
export function resolveChoiceEffect(choice: CouncilChoice, house: { lord?: LordProfile } | null): CouncilEffect {
  if (choice.traitBonus && hasTrait(house, choice.traitBonus.trait)) return mergeEffects(choice.effect, choice.traitBonus.effect);
  return choice.effect;
}

/** Coût (valeurs positives) d'un effet, pour vérifier qu'il est payable. */
export function councilCost(effect: CouncilEffect): Partial<ResourceAmounts> {
  const cost: Partial<ResourceAmounts> = {};
  for (const id of RESOURCE_IDS) {
    const value = effect.resources?.[id] ?? 0;
    if (value < 0) cost[id] = -value;
  }
  return cost;
}

/** Lignes lisibles : « +15 Influence », « Tension accrue (60 s) »… */
export function describeCouncilEffect(effect: CouncilEffect): { text: string; tone: "gain" | "cost" | "neutral" }[] {
  const lines: { text: string; tone: "gain" | "cost" | "neutral" }[] = [];
  for (const id of RESOURCE_IDS) {
    const value = effect.resources?.[id];
    if (!value) continue;
    lines.push({ text: `${value > 0 ? "+" : "−"}${Math.abs(value)} ${RESOURCES[id].label}`, tone: value > 0 ? "gain" : "cost" });
  }
  if (effect.recruit) lines.push({ text: `Rallie un régiment de ${UNITS[effect.recruit].label}`, tone: "gain" });
  if (effect.fervorMs) {
    lines.push({ text: `Ferveur : +${Math.round(FERVOR_ATTACK_BONUS * 100)} % attaque (${effect.fervorMs / 1000} s)`, tone: "gain" });
  }
  if (effect.unrestMs) {
    lines.push({
      text: `Tension accrue : −${Math.round(UNREST_PRODUCTION_MALUS * 100)} % production (${effect.unrestMs / 1000} s)`,
      tone: "cost",
    });
  }
  return lines;
}

export function traitBonusLabel(choice: CouncilChoice) {
  return choice.traitBonus ? LORD_TRAITS[choice.traitBonus.trait].label : null;
}
