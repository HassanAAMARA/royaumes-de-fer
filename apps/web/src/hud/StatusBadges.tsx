"use client";

import {
  BETRAYAL_ATTACK_BONUS,
  EXILE_PRODUCTION_FACTOR,
  OATHBREAKER_BOUNTY_GOLD,
  OATHBREAKER_RECRUIT_SURCHARGE,
  SEATS,
  type Lord,
  type SeatId,
} from "@realms/shared";
import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/stores/worldStore";
import { formatDuration } from "./format";

const percent = (value: number) => `${Math.round(value * 100)} %`;

/** Statuts du joueur : exil, sièges subis, Furie du traître, Parjure, Famine. */
export function StatusBadges({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const focusCamera = useWorldStore((s) => s.focusCamera);
  const besieged = useWorldStore(
    useShallow((s) =>
      Object.values(s.snapshot?.castles ?? {}).flatMap((c) => (c.ownerId === me.id && c.besieged ? [c.id as SeatId] : [])),
    ),
  );
  const frenzy = me.frenzyUntilMs - gameTimeMs;
  const oathbreaker = me.oathbreakerUntilMs - gameTimeMs;
  if (frenzy <= 0 && oathbreaker <= 0 && !me.starving && !me.exiled && besieged.length === 0) return null;

  return (
    <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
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
