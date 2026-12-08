// The builder's Share card: a form's link, and a QR code of the link to print or show.
import { useMemo, useState } from "react";
import { Button, Field, Notice } from "@slice/kit";
import { saveFile } from "./answers.js";
import { Card } from "./card.tsx";
import { plainName } from "./csv.js";
import { linkFor } from "./form.js";
import { qrCells, qrSvg } from "./qr.js";

/** How wide the PNG is, in pixels: enough to print a hand's width across and stay sharp. */
const PNG_SIDE = 1024;

/** The code as a PNG. Each cell is a whole number of pixels, so its edges are sharp. */
function pngOf(link: string): Promise<Blob> {
  const cells = qrCells(link);
  const scale = Math.floor(PNG_SIDE / cells.length);
  const edge = Math.floor((PNG_SIDE - scale * cells.length) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PNG_SIDE;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, PNG_SIDE, PNG_SIDE);
  pen.fillStyle = "#000000";
  cells.forEach((row: boolean[], y: number) =>
    row.forEach((dark, x) => {
      if (dark) pen.fillRect(edge + x * scale, edge + y * scale, scale, scale);
    }),
  );
  return new Promise((done, failed) =>
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture could not be made."))), "image/png"),
  );
}

export function Share({ form }: { form: { id: string; title: string; audience: "members" | "anyone"; state: "draft" | "open" | "closed" } }) {
  const link = linkFor(form, window.location.origin);
  const svg = useMemo(() => qrSvg(link), [link]);
  const [said, setSaid] = useState<{ kind: "note" | "error"; text: string } | null>(null);
  const name = `${plainName(form.title)}-qr`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setSaid({ kind: "note", text: "Link copied." });
    } catch {
      setSaid({ kind: "error", text: "The link could not be copied. Select it and copy it yourself." });
    }
  }
  async function png() {
    try {
      saveFile(`${name}.png`, "image/png", await pngOf(link));
    } catch (problem) {
      setSaid({ kind: "error", text: (problem as Error).message });
    }
  }

  return (
    <Card title="Share">
      {form.state === "draft" && <p className="cb-fine">This form is a draft, so the link does not work yet.</p>}
      {form.state === "closed" && <p className="cb-fine">This form is closed, so the link takes no answers.</p>}
      <Field label="Link" value={link} onChange={() => {}} readOnly onFocus={(event) => event.target.select()} />
      <div className="cb-actions cb-actions-tight">
        <Button kind="secondary" onClick={() => void copy()}>
          Copy link
        </Button>
      </div>
      {said && <Notice kind={said.kind}>{said.text}</Notice>}
      <img
        className="cb-qr"
        alt="QR code for this form's link"
        width={200}
        height={200}
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      />
      <div className="cb-actions cb-actions-tight">
        <Button kind="secondary" onClick={() => void png()}>
          Download PNG
        </Button>
        <Button kind="secondary" onClick={() => saveFile(`${name}.svg`, "image/svg+xml", svg)}>
          Download SVG
        </Button>
      </div>
      <p className="cb-fine">
        {form.audience === "anyone"
          ? "People outside Slice reach this form only after a Slice admin opens this app under Open pages. Until then they are asked to sign in."
          : "Members sign in to Slice before they answer."}
      </p>
    </Card>
  );
}
