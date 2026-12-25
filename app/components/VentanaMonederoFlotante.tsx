"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { limitarPosicionVentana, type PuntoVentana } from "@/lib/posicionVentana";

type Arrastre = { pointerId: number; origenX: number; origenY: number; posicion: PuntoVentana };

export default function VentanaMonederoFlotante({ titulo, cerrar, children }: {
  titulo: string;
  cerrar: () => void;
  children: ReactNode;
}) {
  const [posicion, setPosicion] = useState<PuntoVentana | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const cerrarRef = useRef<HTMLButtonElement | null>(null);
  const arrastre = useRef<Arrastre | null>(null);
  const tituloId = useId();

  function ajustar(punto: PuntoVentana, elemento: HTMLElement) {
    const rect = elemento.getBoundingClientRect();
    return limitarPosicionVentana(punto, {width: rect.width, height: rect.height},
      {width: window.innerWidth, height: window.innerHeight});
  }

  useLayoutEffect(() => {
    const elemento = panel.current;
    if (!elemento) return;
    const rect = elemento.getBoundingClientRect();
    setPosicion(ajustar({x: rect.left, y: rect.top}, elemento));
    cerrarRef.current?.focus({preventScroll: true});
  }, []);

  useEffect(() => {
    const elemento = panel.current;
    if (!elemento) return;
    const reajustar = () => {
      setPosicion(anterior => {
        if (!anterior) return anterior;
        const nueva = ajustar(anterior, elemento);
        return anterior.x === nueva.x && anterior.y === nueva.y ? anterior : nueva;
      });
    };
    window.addEventListener("resize", reajustar);
    const observador = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reajustar) : null;
    observador?.observe(elemento);
    return () => {
      window.removeEventListener("resize", reajustar);
      observador?.disconnect();
      arrastre.current = null;
    };
  }, []);

  function iniciarArrastre(evento: PointerEvent<HTMLDivElement>) {
    if (!evento.isPrimary || evento.button !== 0 || !panel.current) return;
    const rect = panel.current.getBoundingClientRect();
    evento.preventDefault();
    evento.currentTarget.focus({preventScroll: true});
    arrastre.current = {
      pointerId: evento.pointerId,
      origenX: evento.clientX,
      origenY: evento.clientY,
      posicion: {x: rect.left, y: rect.top}
    };
    evento.currentTarget.setPointerCapture(evento.pointerId);
  }
  function mover(evento: PointerEvent<HTMLDivElement>) {
    const inicio = arrastre.current;
    if (!inicio || inicio.pointerId !== evento.pointerId || !panel.current) return;
    setPosicion(ajustar({
      x: inicio.posicion.x + evento.clientX - inicio.origenX,
      y: inicio.posicion.y + evento.clientY - inicio.origenY
    }, panel.current));
  }
  function terminar(evento: PointerEvent<HTMLDivElement>) {
    if (arrastre.current?.pointerId === evento.pointerId) arrastre.current = null;
  }
  function moverConTeclado(evento: KeyboardEvent<HTMLDivElement>) {
    const paso = evento.shiftKey ? 40 : 10;
    const offsets: Record<string, PuntoVentana> = {
      ArrowLeft: {x: -paso, y: 0}, ArrowRight: {x: paso, y: 0},
      ArrowUp: {x: 0, y: -paso}, ArrowDown: {x: 0, y: paso},
    };
    const delta = offsets[evento.key], elemento = panel.current;
    if (!delta || !elemento) return;
    evento.preventDefault();
    const rect = elemento.getBoundingClientRect();
    setPosicion(ajustar({x: rect.left + delta.x, y: rect.top + delta.y}, elemento));
  }
  if (typeof document === "undefined") return null;

  // Portal: fuera de la tabla y de los contenedores de la ficha; sin fondo modal,
  // de manera que la ficha sigue siendo utilizable. El scroll está en el contenido.
  return createPortal(
    <section ref={panel} role="dialog" aria-modal={false} aria-labelledby={tituloId}
      onKeyDown={evento => {if (evento.key === "Escape") {evento.preventDefault();evento.stopPropagation();cerrar();}}}
      className="fixed z-[80] flex flex-col overflow-hidden border border-zinc-300 bg-white shadow-2xl print:hidden"
      style={{
        width: "min(760px, calc(100vw - 24px))", maxHeight: "calc(100vh - 24px)",
        left: posicion ? posicion.x : "50%", top: posicion ? posicion.y : "50%",
        transform: posicion ? undefined : "translate(-50%, -50%)",
      }}>
      <header className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-zinc-100">
        <div tabIndex={0} title="Arrastra para mover la ventana. También puedes usar las flechas del teclado."
          aria-label="Mover ventana: usa las flechas del teclado"
          className="min-w-0 flex-1 cursor-move select-none touch-none px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-900"
          onPointerDown={iniciarArrastre} onPointerMove={mover}
          onPointerUp={terminar} onPointerCancel={terminar} onLostPointerCapture={terminar}
          onKeyDown={moverConTeclado}>
          <h2 id={tituloId} className="truncate text-sm font-semibold text-zinc-800">{titulo}</h2>
        </div>
        <button ref={cerrarRef} type="button" onClick={cerrar}
          className="mr-2 border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          aria-label="Cerrar monedero">Cerrar</button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
    </section>,
    document.body
  );
}
