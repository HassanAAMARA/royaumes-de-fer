import {
  MAP_EVENT_HOLD_MS,
  MAP_EVENTS,
  OATHBREAKER_BOUNTY_GOLD,
  RELICS,
  SEATS,
  SIEGE_DUEL_CASTLE_LOSS,
  SUDDEN_DEATH_SIEGE_BONUS,
  SUDDEN_DEATH_UPKEEP_FACTOR,
  UNITS,
  UPGRADES,
  VENDETTA_BONUS_GOLD,
  VENDETTA_BONUS_INFLUENCE,
  type WorldEvent,
  type WorldSnapshot,
} from "@realms/shared";
import type { Toast } from "@/stores/worldStore";

/** Traduit un événement du monde en notification, du point de vue du joueur local. */
export function describeEvent(
  event: WorldEvent,
  snapshot: WorldSnapshot,
  me: string,
): Pick<Toast, "tone" | "message"> | null {
  const name = (lordId: string | null) => (lordId && snapshot.lords[lordId]?.house.name) || "une Maison oubliée";

  switch (event.type) {
    case "notice":
      return event.to === me ? { tone: event.tone, message: event.message } : null;

    case "pactProposed":
      if (event.targetId === me) {
        return { tone: "info", message: `La Maison ${name(event.proposerId)} vous propose un Pacte de Sang. Répondez depuis la Diplomatie.` };
      }
      if (event.proposerId === me) return { tone: "info", message: `Pacte de Sang proposé à la Maison ${name(event.targetId)}.` };
      return null;

    case "pactFormed": {
      if (event.a === me || event.b === me) {
        return { tone: "success", message: `Pacte de Sang scellé avec la Maison ${name(event.a === me ? event.b : event.a)}.` };
      }
      return { tone: "info", message: `Les Maisons ${name(event.a)} et ${name(event.b)} ont scellé un Pacte de Sang.` };
    }

    case "pactRefused":
      return event.proposerId === me ? { tone: "error", message: `La Maison ${name(event.targetId)} ${event.reason}.` } : null;

    case "betrayal":
      if (event.betrayerId === me) {
        return { tone: "betrayal", message: `Vous avez trahi la Maison ${name(event.victimId)}. Furie +35 % pendant 60 s, mais vous voilà Parjure.` };
      }
      if (event.victimId === me) return { tone: "betrayal", message: `La Maison ${name(event.betrayerId)} vous a trahi !` };
      return { tone: "betrayal", message: `La Maison ${name(event.betrayerId)} a trahi la Maison ${name(event.victimId)} !` };

    case "armyDestroyed": {
      if (event.ownerId === me) {
        const unit = snapshot.armies[event.armyId]?.unit;
        return { tone: "error", message: `Un régiment${unit ? ` de ${UNITS[unit].label}` : ""} a été anéanti par la Maison ${name(event.killerId)}.` };
      }
      if (event.killerId === me) {
        const bounty = event.bounty > 0 ? ` Prime du Parjure : +${OATHBREAKER_BOUNTY_GOLD} Or !` : "";
        return { tone: "success", message: `Régiment de la Maison ${name(event.ownerId)} anéanti.${bounty}` };
      }
      return null;
    }

    case "famine":
      return event.lordId === me
        ? { tone: "error", message: "Famine ! Vos greniers sont vides : vos soldats désertent faute de Vivres." }
        : null;

    case "siegeStarted": {
      const castle = SEATS[event.castleId].name;
      if (event.ownerId === me) return { tone: "error", message: `${castle} est assiégé par la Maison ${name(event.attackerId)} ! Défendez vos remparts.` };
      if (event.attackerId === me) return { tone: "info", message: `Vos béliers frappent les remparts de ${castle}.` };
      return null;
    }

    case "castleCaptured": {
      const castle = SEATS[event.castleId].name;
      if (event.toId === me) return { tone: "success", message: `${castle} est tombé ! Votre bannière flotte sur le donjon : production accrue.` };
      if (event.fromId === me) return { tone: "error", message: `${castle} est tombé aux mains de la Maison ${name(event.toId)}.` };
      return { tone: "info", message: `La Maison ${name(event.toId)} s'empare de ${castle}.` };
    }

    case "lordFallen":
      if (event.lordId === me) return null;
      return { tone: "info", message: `Le seigneur de la Maison ${name(event.lordId)} est tombé. Son héritier a pris le chemin de l'exil.` };

    case "lordEliminated":
      return { tone: "info", message: `La Maison ${event.houseName} est éteinte, vaincue par la Maison ${name(event.killerId)}.` };

    case "heirRestored": {
      const castle = SEATS[event.castleId].name;
      if (event.lordId === me) return { tone: "success", message: `L'exil prend fin : vous reprenez ${castle} !` };
      return { tone: "info", message: `L'héritier de la Maison ${name(event.lordId)} a repris ${castle}.` };
    }

    case "offensive":
      if (event.targetLordId === me) return { tone: "error", message: `La Maison ${name(event.attackerId)} a lancé une offensive contre vous !` };
      return null;

    case "heroFallen": {
      const delay = Math.round(event.respawnInMs / 1000);
      if (event.lordId === me) {
        return { tone: "error", message: `${event.fallenName} est tombé au combat ! Son Héritier, ${event.heirName}, reprendra l'épée dans ${delay} s.` };
      }
      if (event.killerId === me) return { tone: "success", message: `Vous avez abattu ${event.fallenName}, Seigneur de la Maison ${name(event.lordId)} !` };
      return { tone: "info", message: `${event.fallenName}, Seigneur de la Maison ${name(event.lordId)}, est tombé au combat.` };
    }

    case "crowned":
      return event.lordId === me
        ? { tone: "success", message: "Les cinq châteaux vous appartiennent : vous êtes couronné Souverain des Royaumes de Fer !" }
        : { tone: "info", message: `La Maison ${name(event.lordId)} tient les cinq châteaux et ceint la couronne des Royaumes de Fer.` };

    case "mapEventSpawned": {
      const spec = MAP_EVENTS[event.kind];
      return {
        tone: "info",
        message: `${spec.label} : ${spec.blurb}. Tenez la zone ${MAP_EVENT_HOLD_MS / 1000} s pour l'emporter (marqueur lumineux sur la carte).`,
      };
    }

    case "mapEventClaimed": {
      const spec = MAP_EVENTS[event.kind];
      const loot = [`${event.gold} Or`, event.steel > 0 && `${event.steel} Acier`, event.food > 0 && `${event.food} Vivres`].filter(Boolean).join(", ");
      if (event.lordId === me) return { tone: "success", message: `${spec.label} : butin remporté ! +${loot}.` };
      return { tone: "info", message: `La Maison ${name(event.lordId)} s'empare de ${event.kind === "caravan" ? "la" : "du"} ${spec.label} (${loot}).` };
    }

    case "mapEventExpired":
      return { tone: "info", message: `${MAP_EVENTS[event.kind].label} : personne ne l'a emporté, le butin s'est évanoui.` };

    case "vendettaSworn": {
      if (event.lordId !== me) return null;
      const how = event.cause === "castle" && event.castleId ? `Reprenez ${SEATS[event.castleId].name}` : "Abattez son Seigneur";
      return {
        tone: "error",
        message: `Vendetta : la Maison ${name(event.enemyId)} est votre Ennemi Juré ! ${how} pour être vengé (+${VENDETTA_BONUS_GOLD} Or, +${VENDETTA_BONUS_INFLUENCE} Influence).`,
      };
    }

    case "vendettaAvenged":
      if (event.lordId === me) {
        return {
          tone: "success",
          message: `Vengeance accomplie ! La Maison ${name(event.enemyId)} est châtiée : +${VENDETTA_BONUS_GOLD} Or, +${VENDETTA_BONUS_INFLUENCE} Influence.`,
        };
      }
      return null;

    case "siegeDuelWon": {
      const castle = SEATS[event.castleId].name;
      const percent = Math.round(SIEGE_DUEL_CASTLE_LOSS * 100);
      if (event.lordId === me) {
        return { tone: "success", message: `Duel gagné devant ${castle} ! La garnison perd courage : −${percent} % de PV sur ses remparts. Frappez maintenant.` };
      }
      if (event.loserId === me) return { tone: "error", message: `Votre Seigneur a perdu son duel devant ${castle} : la garnison perd courage (−${percent} % de PV).` };
      return null;
    }

    case "upgradeBought":
      return event.lordId === me
        ? { tone: "success", message: `${UPGRADES[event.upgrade].label} niveau ${event.level} : ${UPGRADES[event.upgrade].effect}.` }
        : null;

    case "suddenDeath":
      return {
        tone: "error",
        message: `L'ASSAUT FINAL commence ! Sièges +${Math.round(SUDDEN_DEATH_SIEGE_BONUS * 100)} %, entretien en Vivres ×${SUDDEN_DEATH_UPKEEP_FACTOR}, les Maisons rivales lancent toutes leurs troupes. Prenez le trône !`,
      };

    case "relicFound": {
      const relic = RELICS[event.relic];
      const how = event.source === "treasure" ? "dans le Trésor Contesté" : "sur le Seigneur vaincu aux portes";
      if (event.lordId === me) return { tone: "success", message: `Relique trouvée ${how} : ${relic.label} (${relic.effect}).` };
      return { tone: "info", message: `La Maison ${name(event.lordId)} s'empare d'une relique : ${relic.label}.` };
    }

    // Effets visuels seulement (voir combatFeel).
    case "heroStrike":
    case "heroParry":
      return null;
  }
}
