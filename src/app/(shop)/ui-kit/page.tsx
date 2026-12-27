import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Button } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { Notice } from "@/ui/notice";
import { RadioGroup } from "@/ui/radio-group";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";
import { Status } from "@/ui/status";

import { DrawerDemo, ErrorDemo, FormDemo } from "./demos";

export const metadata: Metadata = { title: "UI kit", robots: { index: false } };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="type-display border-b border-line pb-3 text-28">{title}</h2>
      <div className="mt-6 flex flex-col items-start gap-4">{children}</div>
    </section>
  );
}

export default function UiKitPage() {
  return (
    <>
      <h1 className="type-display text-40">UI kit</h1>
      <p className="mt-4 max-w-[66ch] text-ink-2">The parts the store is built from, with every screen state.</p>

      <Section title="Buttons and status">
        <div className="flex flex-wrap gap-3">
          <Button>Add to cart</Button>
          <Button variant="secondary">Compare</Button>
          <Button variant="quiet">Remove</Button>
          <Button disabled>Sold out</Button>
        </div>
        <div className="flex flex-wrap gap-6">
          <Status tone="ok" label="In stock" />
          <Status tone="warn" label="2 left" />
          <Status tone="danger" label="Does not fit this body" />
          <Status tone="neutral" label="Preorder" />
        </div>
      </Section>

      <Section title="Choice">
        <div className="w-full max-w-sm">
          <RadioGroup
            legend="Film back"
            name="back"
            defaultValue="6x9"
            options={[
              { value: "6x6", label: "6x6 back", detail: "12 frames on 120 film" },
              { value: "6x9", label: "6x9 back", detail: "8 frames on 120 film" },
              { value: "4x5", label: "4x5 holder", unavailable: "Needs a V2 mount body." },
            ]}
          />
        </div>
      </Section>

      <Section title="Form">
        <FormDemo />
      </Section>

      <Section title="Drawer">
        <DrawerDemo />
      </Section>

      <Section title="Loading">
        <div className="w-full max-w-sm">
          <LoadingRegion label="Loading the product">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="mt-3 h-6 w-2/3" />
          </LoadingRegion>
        </div>
      </Section>

      <Section title="Empty">
        <div className="w-full">
          <EmptyState as="h3" title="No lenses match" action={<Button variant="secondary">Remove the 6x6 filter</Button>}>
            No lens covers 6x6 at this focal length.
          </EmptyState>
        </div>
      </Section>

      <Section title="Partial">
        <div className="w-full">
          <Notice tone="warn" title="Stock levels are unavailable right now">
            Prices and specifications are current.
          </Notice>
        </div>
      </Section>

      <Section title="Error with retry">
        <div className="w-full">
          <ErrorDemo />
        </div>
      </Section>
    </>
  );
}
