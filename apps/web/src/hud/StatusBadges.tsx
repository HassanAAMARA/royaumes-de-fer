"use client";

import {
  BETRAYAL_ATTACK_BONUS,
  EXILE_PRODUCTION_FACTOR,
  FERVOR_ATTACK_BONUS,
  OATHBREAKER_BOUNTY_GOLD,
  OATHBREAKER_RECRUIT_SURCHARGE,
  SEATS,
  SUDDEN_DEATH_MS,
  SUDDEN_DEATH_SIEGE_BONUS,
  SUDDEN_DEATH_UPKEEP_FACTOR,
  SUDDEN_DEATH_WARNING_MS,
  UNREST_PRODUCTION_MALUS,
  VENDETTA_BONUS_GOLD,
  VENDETTA_BONUS_INFLUENCE,
  type Lord,
  type SeatId,
} from "@realms/shared";
import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/stores/worldStore";
import { formatDuration } from "./format";
import { VendettaIcon } from "./VendettaIcon";

const percent = (value: number) => `${Math.round(value * 100)} %`;

/** Statuts du joueur : exil, sièges subis, Furie du traître, Parjure, Famine. */
export function StatusBadges({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const focusCamera = useWorldStore((s) => s.focusCamera);
  const besieged = useWorldStore(
    useShallow((s) =>
      Object.values(s.snapshot?.castles ?? {}).flatMap((c) => (c.ownerId === me.id && c.besieged ? [c.id as SeatId] : [])),
    ),
  );
  const heirIn = useWorldStore((s) => {
    const hero = s.snapshot?.heroes[me.id];
    return hero && !hero.alive ? hero.respawnAtMs : 0;
  });
  const enemyName = useWorldStore((s) => (me.swornEnemyId ? s.snapshot?.lords[me.swornEnemyId]?.house.name : undefined));
  const enemyCastle = useWorldStore((s) =>
    me.swornEnemyId ? Object.values(s.snapshot?.castles ?? {}).find((c) => c.ownerId === me.swornEnemyId)?.id : undefined,
  );
  const frenzy = me.frenzyUntilMs - gameTimeMs;
  const oathbreaker = me.oathbreakerUntilMs - gameTimeMs;
  const unrest = me.unrestUntilMs - gameTimeMs;
  const fervor = me.fervorUntilMs - gameTimeMs;
  const mourning = heirIn - gameTimeMs;
  const finalAssaultIn = SUDDEN_DEATH_MS - gameTimeMs;
  const finalAssault = finalAssaultIn <= SUDDEN_DEATH_WARNING_MS;
  if (
    !finalAssault &&
    !enemyName &&
    frenzy <= 0 &&
    oathbreaker <= 0 &&
    unrest <= 0 &&
    fervor <= 0 &&
    mourning <= 0 &&
    !me.starving &&
    !me.exiled &&
    besieged.length === 0
  ) {
    return null;
  }

  const finalAssaultEffects = `sièges +${percent(SUDDEN_DEATH_SIEGE_BONUS)}, entretien en Vivres ×${SUDDEN_DEATH_UPKEEP_FACTOR}, les Maisons rivales lancent toutes leurs troupes`;

  return (
    <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
      {finalAssault &&
        (finalAssaultIn > 0 ? (
          <Badge
            className="border-red-400/60 bg-[linear-gradient(180deg,rgba(60,14,10,0.95),rgba(26,6,4,0.95))] text-red-100"
            title={`Bientôt l'Assaut Final : ${finalAssaultEffects}. Préparez vos remparts et vos greniers.`}
          >
            ASSAUT FINAL DANS {formatDuration(finalAssaultIn)}
          </Badge>
        ) : (
          <Badge
            className="animate-pulse border-red-500/90 bg-[linear-gradient(180deg,rgba(140,16,8,0.95),rgba(60,6,2,0.95))] text-red-50"
            title={`L'Assaut Final : ${finalAssaultEffects}. Prenez le trône !`}
          >
            ⚔ ASSAUT FINAL · sièges +{percent(SUDDEN_DEATH_SIEGE_BONUS)} · entretien ×{SUDDEN_DEATH_UPKEEP_FACTOR}
          </Badge>
        ))}
      {me.exiled && (
        <Badge
          onClick={() => focusCamera(me.campX, me.campZ)}
          className="border-amber-500/80 bg-[linear-gradient(180deg,rgba(70,45,10,0.95),rgba(30,18,4,0.95))] text-amber-100"
          title={`Votre seigneur est tombé. Production ×${EXILE_PRODUCTION_FACTOR} jusqu'à la reconquête d'un château. Cliquez pour centrer la vue sur le campement.`}
        >
          HÉRITIER EN EXIL · reprenez un château
        </Badge>
      )}
      {besieged.map((id) => (
        <Badge
          key={id}
          onClick={() => focusCamera(SEATS[id].x, SEATS[id].z)}
          className="animate-pulse border-orange-500/80 bg-[linear-gradient(180deg,rgba(110,30,6,0.95),rgba(50,12,2,0.95))] text-orange-100"
          title="Vos remparts sont sous les coups de l'ennemi. Cliquez pour centrer la vue."
        >
          SIÈGE · {SEATS[id].name}
        </Badge>
      ))}
      {enemyName && (
        <Badge
          onClick={() => {
            const seat = (me.swornCastleId || enemyCastle) as SeatId | undefined;
            if (seat) focusCamera(SEATS[seat].x, SEATS[seat].z);
          }}
          className="flex items-center gap-1.5 border-red-500/80 bg-[linear-gradient(180deg,rgba(100,10,10,0.95),rgba(42,4,4,0.95))] text-red-100"
          title={`Ennemi Juré : la Maison ${enemyName}. ${
            me.swornCastleId ? `Reprenez ${SEATS[me.swornCastleId as SeatId].name}` : "Abattez son Seigneur"
          } (ou anéantissez sa Maison) : +${VENDETTA_BONUS_GOLD} Or, +${VENDETTA_BONUS_INFLUENCE} Influence. Cliquez pour centrer la vue.`}
        >
          <VendettaIcon className="h-4 w-4 text-red-300" />
          VENDETTA · {enemyName}
        </Badge>
      )}
      {frenzy > 0 && (
        <Badge
          className="border-orange-400/70 bg-[linear-gradient(180deg,rgba(120,40,10,0.95),rgba(60,18,6,0.95))] text-orange-100"
          title={`Vos armées frappent ${percent(BETRAYAL_ATTACK_BONUS)} plus fort.`}
        >
          FURIE +{percent(BETRAYAL_ATTACK_BONUS)} · {formatDuration(frenzy)}
        </Badge>
      )}
      {oathbreaker > 0 && (
        <Badge
          className="border-red-500/80 bg-[linear-gradient(180deg,rgba(90,8,8,0.95),rgba(40,4,4,0.95))] text-red-100 animate-pulse"
          title={`Recrutement +${percent(OATHBREAKER_RECRUIT_SURCHARGE)} ; ${OATHBREAKER_BOUNTY_GOLD} Or promis à quiconque anéantit l'un de vos régiments. Les seigneurs IA refusent tout pacte et vous attaquent en priorité.`}
        >
          PARJURE · {formatDuration(oathbreaker)}
        </Badge>
      )}
      {mourning > 0 && (
        <Badge
          className="border-stone-300/60 bg-[linear-gradient(180deg,rgba(40,40,46,0.95),rgba(14,14,18,0.95))] text-stone-100"
          title="Votre Seigneur est tombé au combat. Son Héritier reprendra l'épée devant votre château principal."
        >
          DEUIL · l&apos;Héritier arrive dans {formatDuration(mourning)}
        </Badge>
      )}
      {fervor > 0 && (
        <Badge
          className="border-amber-300/70 bg-[linear-gradient(180deg,rgba(110,80,18,0.95),rgba(50,34,6,0.95))] text-amber-100"
          title={`Décision du Conseil Restreint : vos régiments frappent ${percent(FERVOR_ATTACK_BONUS)} plus fort.`}
        >
          FERVEUR +{percent(FERVOR_ATTACK_BONUS)} · {formatDuration(fervor)}
        </Badge>
      )}
      {unrest > 0 && (
        <Badge
          className="border-rose-400/70 bg-[linear-gradient(180deg,rgba(90,24,40,0.95),rgba(40,8,16,0.95))] text-rose-100"
          title={`Décision du Conseil Restreint : le peuple gronde, production −${percent(UNREST_PRODUCTION_MALUS)}.`}
        >
          TENSION −{percent(UNREST_PRODUCTION_MALUS)} · {formatDuration(unrest)}
        </Badge>
      )}
      {me.starving && (
        <Badge className="border-stone-400/70 bg-[linear-gradient(180deg,rgba(70,60,40,0.95),rgba(30,25,15,0.95))] text-amber-100">
          FAMINE · vos soldats désertent
        </Badge>
      )}
    </div>
  );
}

interface BadgeProps {
  className: string;
  title?: string;
  onClick?: () => void;
  children: ReactNode;
}

function Badge({ className, title, onClick, children }: BadgeProps) {
  const base = `rounded-[3px] border px-3 py-1 font-display text-xs tracking-[0.2em] shadow-[0_4px_12px_rgba(0,0,0,0.5)] ${className}`;
  if (onClick) {
    return (
      <button type="button" title={title} onClick={onClick} className={`${base} cursor-pointer hover:brightness-125`}>
        {children}
      </button>
    );
  }
  return (
    <div title={title} className={base}>
      {children}
    </div>
  );
}
