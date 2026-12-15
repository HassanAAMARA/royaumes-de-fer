import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 bg-[radial-gradient(ellipse_at_center,#232733_0%,#0d0e12_70%)] px-6 text-center">
      <div className="space-y-4">
        <p className="font-display text-sm tracking-[0.5em] text-amber-200/60">L&apos;HIVER NE PARDONNE PAS</p>
        <h1 className="font-display text-5xl font-bold tracking-widest text-amber-100 sm:text-7xl">
          Royaumes de Fer
        </h1>
        <p className="mx-auto max-w-xl text-stone-400">
          Bâtissez votre Maison, levez des armées et forgez des alliances que vous trahirez peut-être.
        </p>
      </div>
      <Link
        href="/play"
        className="rounded-sm border border-amber-700/70 bg-gradient-to-b from-stone-700 to-stone-900 px-10 py-3 font-display tracking-[0.3em] text-amber-100 shadow-[0_0_25px_rgba(180,120,40,0.25)] transition hover:border-amber-500 hover:text-white"
      >
        ENTRER DANS LE ROYAUME
      </Link>
    </main>
  );
}
