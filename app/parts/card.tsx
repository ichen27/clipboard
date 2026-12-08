// A card with a heading, like the kit's Section, that is also a named region of the page: a
// screen reader can list a screen's cards and jump to one.
import { useId } from "react";
import type { ReactNode } from "react";

export function Card({ title, children }: { title: string; children?: ReactNode }) {
  const id = useId();
  return (
    <section className="kit-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}
