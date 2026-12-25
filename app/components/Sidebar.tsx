"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

const enlaces = [
  { href: "/", texto: "Socios" },
  { href: "/familias", texto: "Familias" },
  { href: "/listados", texto: "Listados" },
  { href: "/contabilidad-v2", texto: "Contabilidad" },
  { href: "/loterias", texto: "Loterías" },
  { href: "/monedero", texto: "Monedero" },
  { href: "/configuracion", texto: "Configuración" },
];

export default function Sidebar() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const menuId = useId();
  const botonMenu = useRef<HTMLButtonElement>(null);

  async function cerrarSesion() {
    setAbierto(false);
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <aside
      className="gs-sidebar sticky top-0 h-screen w-56 shrink-0 overflow-y-auto bg-zinc-500 p-6 text-white"
      onKeyDown={(evento) => {
        if (evento.key === "Escape" && abierto) {
          setAbierto(false);
          botonMenu.current?.focus();
        }
      }}
    >
      <div className="gs-sidebar-header">
        <h2 className="mb-8 text-2xl font-bold">Gestión Socios</h2>
        <button
          ref={botonMenu}
          className="gs-menu-toggle"
          type="button"
          aria-expanded={abierto}
          aria-controls={menuId}
          onClick={() => setAbierto((valor) => !valor)}
        >
          <span aria-hidden="true">{abierto ? "✕" : "☰"}</span>
          {abierto ? "Cerrar menú" : "Menú"}
        </button>
      </div>
      <div id={menuId} className="gs-sidebar-links" data-open={abierto}>
        <nav className="space-y-2" aria-label="Menú principal">
          {enlaces.map(({ href, texto }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setAbierto(false)}
              className="block rounded-lg px-4 py-2 hover:bg-zinc-600"
            >
              {texto}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={cerrarSesion}
          className="mt-8 w-full rounded-lg bg-zinc-600 px-4 py-2 text-left hover:bg-zinc-700"
        >
          Cerrar sesión
        </button>
      </div>
    </aside>
  );
}
