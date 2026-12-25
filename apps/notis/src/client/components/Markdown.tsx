import { memo, type MouseEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { markTags } from "@/shared/tags";

interface Node { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[]; position?: { start: { offset?: number }; end: { offset?: number } } }

const inked = (text: string): Node[] => markTags(text).map((p): Node => (p.tag ? { type: "element", tagName: "span", properties: { className: ["text-signature"] }, children: [{ type: "text", value: p.text }] } : { type: "text", value: p.text }));
/** What was heard in the text is underlined, so that one sees what is in the lists. What is done is struck already. */
function underlined(text: string, open: string[]): Node[] {
  for (const o of open) {
    const at = text.indexOf(o);
    if (at < 0) continue;
    return [...underlined(text.slice(0, at), open), { type: "element", tagName: "span", properties: { className: ["heard"] }, children: inked(o) }, ...underlined(text.slice(at + o.length), open)];
  }
  return text ? inked(text) : [];
}

/** Tells where in the text each part comes from, and gives tags their ink. */
function placesAndTags({ open }: { open: string[] }) {
  const walk = (node: Node, plain: boolean) => {
    if (node.type === "element" && node.position) node.properties = { ...node.properties, dataStart: node.position.start.offset, dataEnd: node.position.end.offset };
    const quiet = plain || node.tagName === "code" || node.tagName === "a";
    const struck = node.tagName === "del";
    node.children = node.children?.flatMap((c) => {
      if (c.type !== "text" || quiet) { walk(c, quiet); return [c]; }
      return struck ? inked(c.value ?? "") : underlined(c.value ?? "", open);
    });
  };
  return (tree: Node) => walk(tree, false);
}

/** What react-markdown tells about the source is not for the page. */
function own<T extends { node?: unknown }>(props: T): Omit<T, "node"> { const p = { ...props }; delete p.node; return p; }

const parts: Components = {
  a: (p) => <a {...own(p)} target="_blank" rel="noreferrer" className="text-signature underline underline-offset-4" />,
  // A picture from somewhere else would tell that somewhere that the note was read; it is a link instead.
  img: ({ src, alt }) => (typeof src === "string" && src ? <a href={src} target="_blank" rel="noreferrer" className="text-signature underline underline-offset-4">{alt || src}</a> : <>{alt}</>),
  input: (p) => <input {...own(p)} disabled={false} readOnly className="mr-2.5 size-5 translate-y-0.5 accent-foreground" />,
  table: (p) => <div className="overflow-x-auto"><table {...own(p)} /></div>,
};

/** A note as it reads. A tap says where in the text it was, and a box that is tapped says which. */
export const Markdown = memo(function Markdown({ text, heard = "", onEdit, onTick }: { text: string; /** What was heard and is not done, a line for each. */ heard?: string; onEdit: (at: number) => void; onTick: (at: number) => void }) {
  const click = (e: MouseEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (el.closest("a")) return;
    if (el instanceof HTMLInputElement) { const li = el.closest<HTMLElement>("li[data-start]"); if (li) onTick(Number(li.dataset.start)); return; }
    // Selecting words to copy is not a wish to write.
    if (window.getSelection()?.toString()) return;
    onEdit(Number(el.closest<HTMLElement>("[data-end]")?.dataset.end ?? text.length));
  };
  return (
    <div className="note-prose min-h-24 cursor-text pt-4 wrap-break-word" onClick={click}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]} rehypePlugins={[[placesAndTags, { open: heard ? heard.split("\n") : [] }]]} components={parts}>{text}</ReactMarkdown>
    </div>
  );
});
