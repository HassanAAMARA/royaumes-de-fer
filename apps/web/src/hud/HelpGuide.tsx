"use client";

import { useSettingsStore } from "@/stores/settingsStore";

const CHAPTERS = [
  {
    title: "Le but",
    text: "Vous êtes un Seigneur. Vos châteaux produisent Or, Vivres, Acier et Influence. Levez des armées, prenez les châteaux des autres Maisons. Celui qui tient tous les sièges est couronné.",
  },
  {
    title: "Lever une armée",
    text: "Touches 1, 2 et 3 : Infanterie, Archers, Cavalerie. Recrutez dès le début : les Seigneurs rivaux vous laissent environ cinq minutes avant de marcher sur votre château. Chaque régiment consomme des Vivres, et vous n'en commandez que dix. Clic gauche pour sélectionner. Clic droit sur la carte pour marcher, sur un ennemi pour le poursuivre, sur un château pour l'assiéger.",
  },
  {
    title: "Votre Seigneur",
    text: "Touche V : vous passez derrière lui. Z Q S D pour marcher, Tab pour changer de cible. Approchez-vous du château d'un autre Seigneur : il sort et vous vous battez à l'épée. En Vue Stratégique, clic droit sur lui, votre Seigneur étant sélectionné, le lance à sa rencontre, et la touche C ramène la vue sur votre château. S'il tombe, son héritier reprend l'épée.",
  },
  {
    title: "L'art de l'épée",
    text: "En Vue Incarnée, clic gauche : trois coups enchaînés, le troisième (estocade) frappe plus fort et repousse. Clic maintenu ou A : frappe lourde qui brise la garde. Clic droit maintenu ou C : garde ; parer dans les premiers instants étourdit l'assaillant. Espace : esquive. F : charge éclair sur la cible. R : coup de grâce sur une cible presque vaincue, qui vous soigne et inspire vos troupes. L'endurance, sous la barre de vie, paie esquives et frappes lourdes.",
  },
  {
    title: "Garde et suite",
    text: "Chaque régiment garde le château par défaut : il en défend les abords. Touche G : jusqu'à quatre régiments proches suivent votre Seigneur en formation et frappent la même cible que lui, au combat comme au siège. G de nouveau les renvoie au château. Un régiment sélectionné a aussi son bouton « Suivre le Seigneur » ou « Garder le château ».",
  },
  {
    title: "Alliances",
    text: "Un Pacte de Sang, payé en Influence, arrête les combats entre deux Maisons. Le trahir donne un court avantage au combat, puis vous devenez Parjure : recruter coûte plus cher, et détruire vos régiments rapporte de l'Or à vos ennemis.",
  },
  {
    title: "Le Conseil",
    text: "Toutes les quelques minutes, votre Conseil vous soumet un dilemme. Chaque décision a un prix et une conséquence : ressources, ferveur des troupes ou colère du peuple.",
  },
  {
    title: "Caravanes et trésors",
    text: "Toutes les 4 minutes, une Caravane Royale ou un Trésor Contesté apparaît sur la carte (faisceau lumineux et carte d'annonce en haut : un clic centre la vue). Amenez-y un régiment ou votre Seigneur et tenez la zone 15 s : le butin d'Or, d'Acier et de Vivres est à vous. Un rival hostile dans la zone suspend le compte. Une Maison IA y envoie parfois un régiment.",
  },
  {
    title: "Vendetta et duel aux portes",
    text: "Quand une Maison tue votre Seigneur ou prend l'un de vos châteaux, elle devient votre Ennemi Juré (crâne rouge dans la Diplomatie et sur ses châteaux). L'abattre, reprendre le château perdu ou l'anéantir vous venge : +250 Or, +30 Influence. Et si votre Seigneur gagne un duel à l'épée devant les murs d'un château ennemi, sa garnison perd courage : −30 % de PV sur les remparts.",
  },
  {
    title: "L'hiver et l'exil",
    text: "L'hiver réduit les Vivres et gèle les rivières, qui deviennent franchissables. Si vous perdez votre dernier château, votre héritier survit dans un campement : reprenez un château pour rentrer dans la partie. Un Seigneur IA, lui, disparaît.",
  },
];

/** Parchemin qui explique le principe du jeu. Ouvert à la première partie, puis par le bouton ou F1. */
export function HelpGuide() {
  const open = useSettingsStore((s) => s.helpOpen);
  const closeHelp = useSettingsStore((s) => s.closeHelp);
  if (!open) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[54] flex items-center justify-center bg-black/40">
      <section
        role="dialog"
        aria-labelledby="help-title"
        className="pointer-events-auto relative max-h-[88%] w-[min(680px,92vw)] overflow-y-auto rounded-[4px] border-2 border-[#7a5a2e] bg-[radial-gradient(ellipse_at_center,#f1e4c3_0%,#e2cf9f_70%,#cdb27a_100%)] px-8 pb-6 pt-7 text-stone-900 shadow-[0_20px_60px_rgba(0,0,0,0.7),inset_0_0_40px_rgba(120,80,30,0.35)]"
      >
        <div className="absolute -top-3 left-3 right-3 h-5 rounded-full border border-[#6b4a22] bg-[linear-gradient(180deg,#c9a66b,#8a6634)] shadow-md" />
        <div className="absolute -bottom-3 left-3 right-3 h-5 rounded-full border border-[#6b4a22] bg-[linear-gradient(180deg,#c9a66b,#8a6634)] shadow-md" />

        <header className="text-center">
          <p className="font-display text-[11px] tracking-[0.5em] text-[#7a4b1e]">AU SEIGNEUR QUI ENTRE EN JEU</p>
          <h2 id="help-title" className="mt-1 font-display text-2xl font-bold tracking-wider text-[#3b2410]">
            Le principe
          </h2>
          <div className="mx-auto mt-2 h-px w-48 bg-gradient-to-r from-transparent via-[#7a5a2e] to-transparent" />
        </header>

        <div className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {CHAPTERS.map((chapter) => (
            <article key={chapter.title}>
              <h3 className="font-display text-sm tracking-wider text-[#7a4b1e]">{chapter.title}</h3>
              <p className="mt-0.5 text-[13px] leading-snug text-stone-800">{chapter.text}</p>
            </article>
          ))}
        </div>

        <p className="mt-4 text-center text-[11px] text-[#3b2410]">
          Glisser : caméra · Molette : zoom · C : mon château (garde en Vue Incarnée) · H : masquer l&apos;interface · Échap ou F1 : fermer
        </p>

        <button
          type="button"
          onClick={closeHelp}
          className="mx-auto mt-3 block rounded-sm border border-[#8a6a3a] bg-[#7a4b1e] px-6 py-1.5 font-display text-sm tracking-[0.25em] text-[#f6e7c1] transition hover:bg-[#5a3a18]"
        >
          J&apos;AI COMPRIS
        </button>
      </section>
    </div>
  );
}

/** Bouton qui rouvre le parchemin. */
export function HelpButton() {
  const toggleHelp = useSettingsStore((s) => s.toggleHelp);

  return (
    <button
      type="button"
      onClick={toggleHelp}
      title="Le principe du jeu (F1)"
      className="pointer-events-auto absolute right-4 top-3 z-50 flex items-center gap-1.5 rounded-sm border border-[#6b5434]/70 bg-black/70 px-2.5 py-1.5 font-display text-[11px] tracking-widest text-amber-100 hover:border-amber-400"
    >
      <kbd className="rounded-sm border border-amber-700/80 bg-black/40 px-1 text-[10px] text-amber-300">?</kbd>
      AIDE
    </button>
  );
}
