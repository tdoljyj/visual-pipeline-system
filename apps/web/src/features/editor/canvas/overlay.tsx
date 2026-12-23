"use client";

import { artboards, type DesignDocument, findArtboard, findNode } from "@whimview/design-model";
import { useEditor } from "../state/context.ts";
import { type Box, type Handle, HANDLES, toScreen } from "../state/view.ts";

const CURSORS: Record<Handle, string> = {
  n: "ns-resize",
  s: "ns-resize",
  w: "ew-resize",
  e: "ew-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};
const corner = (handle: Handle) => handle.length === 2;

/** 元素或画板在画布上的位置；看不见的没有。 */
function boxOf(doc: DesignDocument, id: string): (Box & { locked: boolean }) | null {
  const artboard = findArtboard(doc, id);
  if (artboard) {
    const { x, y, width, height } = artboard;
    return { x, y, width, height, locked: false };
  }
  const place = findNode(doc, id);
  if (!place || place.hidden) return null;
  const { width, height } = place.node;
  return { ...place.origin, width, height, locked: place.locked };
}

const placed = ({ x, y, width, height }: Box) => ({ left: x, top: y, width, height });

/** 盖在画板上面的标题、描边和手柄，不随缩放变大变小。 */
export function Overlay() {
  const doc = useEditor((s) => s.doc);
  const view = useEditor((s) => s.view);
  const selection = useEditor((s) => s.selection);
  const hover = useEditor((s) => s.hover);
  const editing = useEditor((s) => s.editing);
  const marquee = useEditor((s) => s.marquee);
  const guides = useEditor((s) => s.guides);
  const [only, more] = selection;
  const single = only !== undefined && more === undefined ? boxOf(doc, only) : null;
  const hovered = hover !== null && !selection.includes(hover) ? boxOf(doc, hover) : null;

  return (
    <div className="pointer-events-none absolute inset-0">
      {artboards(doc).map((artboard) => {
        const box = toScreen(view, artboard);
        return (
          <div
            key={artboard.id}
            data-artboard-title={artboard.id}
            className="pointer-events-auto absolute h-6 cursor-move truncate text-xs leading-6 text-text-2"
            style={{ left: box.x, top: box.y - 24, maxWidth: Math.max(48, box.width) }}
          >
            {artboard.name}
          </div>
        );
      })}
      {hovered && (
        <div className="absolute border border-focus" style={placed(toScreen(view, hovered))} />
      )}
      {selection.map((id) => {
        const box = boxOf(doc, id);
        return (
          box && (
            <div
              key={id}
              data-selected={id}
              className="absolute border border-focus"
              style={placed(toScreen(view, box))}
            />
          )
        );
      })}
      {guides.map(({ axis, at, from, to }) => {
        const vertical = axis === "x";
        const start = toScreen(view, {
          x: vertical ? at : from,
          y: vertical ? from : at,
          width: vertical ? 0 : to - from,
          height: vertical ? to - from : 0,
        });
        return (
          <div
            key={`${axis}${String(at)}`}
            data-guide={axis}
            className={`absolute border-err ${vertical ? "border-l" : "border-t"}`}
            style={placed(start)}
          />
        );
      })}
      {marquee && (
        <div
          data-marquee
          className="absolute border border-focus bg-focus/10"
          style={placed(toScreen(view, marquee))}
        />
      )}
      {single && editing === null && <Handles box={toScreen(view, single)} real={single} />}
    </div>
  );
}

function Handles({ box, real }: { box: Box; real: Box & { locked: boolean } }) {
  // 元素在屏幕上太小时，手柄全放到框外，不然整个元素都会点成缩放。
  const small = Math.min(box.width, box.height) < 24;
  const start = small ? -10 : -3;
  const end = small ? 3 : -4;
  const inside = small ? 0 : 2;
  return (
    <div className="absolute" style={placed(box)}>
      {!real.locked &&
        HANDLES.map((handle) =>
          corner(handle) ? (
            <div
              key={handle}
              data-handle={handle}
              // 看着是 7px，外面多留一圈好点中。
              className={`pointer-events-auto absolute size-[7px] border border-focus bg-surface before:absolute ${small ? "before:-inset-[3px]" : "before:-inset-1.5"}`}
              style={{
                cursor: CURSORS[handle],
                left: handle.includes("w") ? start : box.width + end,
                top: handle.includes("n") ? start : box.height + end,
              }}
            />
          ) : (
            // 边太短时只留四角，免得整个元素都点成缩放。
            (handle === "n" || handle === "s" ? box.width : box.height) > 24 && (
              <div
                key={handle}
                data-handle={handle}
                className="pointer-events-auto absolute"
                style={{
                  cursor: CURSORS[handle],
                  ...(handle === "n" || handle === "s"
                    ? {
                        left: 8,
                        right: 8,
                        height: 6,
                        top: handle === "n" ? inside - 6 : box.height - inside,
                      }
                    : {
                        top: 8,
                        bottom: 8,
                        width: 6,
                        left: handle === "w" ? inside - 6 : box.width - inside,
                      }),
                }}
              />
            )
          ),
        )}
      <div
        className={`absolute top-full left-1/2 -translate-x-1/2 rounded-[4px] ${small ? "mt-3.5" : "mt-2"} bg-surface-2 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-text tabular-nums`}
      >
        {Math.round(real.width)} × {Math.round(real.height)}
      </div>
    </div>
  );
}
