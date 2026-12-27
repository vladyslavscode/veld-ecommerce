"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import type { BuildRenders } from "@/domain/build";
import { Button } from "@/ui/button";

type Phase = "still" | "loading" | "live" | "failed";
type Viewer = ReturnType<(typeof import("@/three/viewer"))["createViewer"]>;

/**
 * The body's render until the customer asks for 3D; the viewer then takes the
 * same box. Its code is fetched on that click and not before.
 */
export function Stage({ image, alt, parts }: { image: string; alt: string; parts: BuildRenders }) {
  const [phase, setPhase] = useState<Phase>("still");
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const latest = useRef(parts);
  const alive = useRef(true);
  const { body, lens, back, finder, field } = parts;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = { body, lens, back, finder, field };
    viewer.current?.show(latest.current);
  }, [body, lens, back, finder, field]);

  const fail = () => {
    viewer.current?.dispose();
    viewer.current = null;
    setPhase("failed");
  };

  const open = async () => {
    setPhase("loading");
    try {
      const { createViewer } = await import("@/three/viewer");
      if (!alive.current || !box.current) return;
      viewer.current = createViewer(box.current, {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onLost: fail,
      });
      viewer.current.show(latest.current);
      setPhase("live");
    } catch (error) {
      console.warn("The 3D view could not start", error);
      fail();
    }
  };

  return (
    <div className="bg-night p-3 text-night-ink">
      <div className="relative aspect-[4/3] bg-sunken">
        {phase !== "live" && (
          <Image
            src={image}
            alt={alt}
            fill
            sizes="(min-width: 1440px) 790px, (min-width: 1024px) 56vw, 100vw"
            className="object-cover"
            loading="eager"
            fetchPriority="high"
          />
        )}
        <div ref={box} className="absolute inset-0" />
      </div>
      <div className="mt-3 flex min-h-11 flex-wrap items-center gap-2">
        {phase === "live" ? (
          <>
            <Button variant="secondary" onClick={() => viewer.current?.turn(-30)}>
              Turn left
            </Button>
            <Button variant="secondary" onClick={() => viewer.current?.turn(30)}>
              Turn right
            </Button>
            <p className="text-13 text-night-ink-2">Drag to turn. Accessories are not shown.</p>
          </>
        ) : (
          <>
            <Button variant="secondary" aria-disabled={phase === "loading" || undefined} onClick={() => phase !== "loading" && void open()}>
              {phase === "loading" ? "Loading 3D" : phase === "failed" ? "Try 3D again" : "View in 3D"}
            </Button>
            <p className="text-13 text-night-ink-2" role="status">
              {phase === "failed" ? "3D could not start here. Every choice works without it." : "The picture shows the body only."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
