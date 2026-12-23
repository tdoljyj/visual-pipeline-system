"use client";

import {
  type Artboard,
  type ArtboardPatch,
  type Container,
  type DesignNode,
  findArtboard,
  findNode,
  fixedSize,
  ICONS,
  type IconName,
  isAutoLayout,
  LENGTH_MAX,
  type NodePatch,
} from "@whimview/design-model";
import { Button, IconButton } from "@whimview/ui";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  addArtboard,
  align,
  type Alignment,
  arrange,
  distribute,
  duplicateSelected,
  type Preset,
  PRESETS,
  removeSelected,
  setLayout,
  wrappable,
  wrapSelected,
} from "../state/actions.ts";
import { useEditor, useStore } from "../state/context.ts";
import {
  ColorField,
  Draft,
  NumberField,
  OptionalColorField,
  Row,
  SelectField,
  TextAreaField,
} from "./fields.tsx";

const WEIGHTS = ["400", "500", "700"] as const;
const SIZINGS = ["fixed", "fill", "hug"] as const;
type Sizing = (typeof SIZINGS)[number];
const LAYOUTS = ["none", "row", "column"] as const;
const JUSTIFY = ["start", "center", "end", "between"] as const;
const ALIGN_ITEMS = ["start", "center", "end"] as const;
const ALIGNMENTS: [Alignment, LucideIcon][] = [
  ["left", AlignStartVertical],
  ["centerX", AlignCenterVertical],
  ["right", AlignEndVertical],
  ["top", AlignStartHorizontal],
  ["centerY", AlignCenterHorizontal],
  ["bottom", AlignEndHorizontal],
];
const ALIGNS = ["left", "center", "right"] as const;

export function Inspector() {
  const doc = useEditor((s) => s.doc);
  const selection = useEditor((s) => s.selection);
  const t = useTranslations("editor.props");
  const [id, more] = selection;
  if (id === undefined) return <AddArtboard />;
  if (more !== undefined) {
    return (
      <Section title={t("selected", { count: selection.length })}>
        <Align spread={selection.length > 2} />
        {wrappable(doc, selection).length > 1 && <Wrap />}
        <Actions />
      </Section>
    );
  }
  const artboard = findArtboard(doc, id);
  if (artboard) return <ArtboardProps key={id} artboard={artboard} />;
  const place = findNode(doc, id);
  if (!place) return null;
  if (place.locked) return <LockedNode node={place.node} />;
  return <NodeProps key={id} node={place.node} placed={isAutoLayout(place.parent)} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-line p-4 last:border-b-0">
      <h2 className="truncate text-xs font-medium text-text">{title}</h2>
      {children}
    </section>
  );
}

function AddArtboard() {
  const store = useStore();
  const t = useTranslations("editor");
  return (
    <Section title={t("props.addArtboard")}>
      {(Object.keys(PRESETS) as Preset[]).map((preset) => {
        const { width, height } = PRESETS[preset];
        const name = t(`devices.${preset}`);
        return (
          <Button
            key={preset}
            variant="secondary"
            size="sm"
            onClick={() => addArtboard(store, preset, name)}
          >
            {name} {width} × {height}
          </Button>
        );
      })}
      <p className="text-xs text-text-2">{t("props.addArtboardHint")}</p>
    </Section>
  );
}

function LockedNode({ node }: { node: DesignNode }) {
  const store = useStore();
  const t = useTranslations("editor.props");
  return (
    <Section title={node.name}>
      <p className="text-xs text-text-2">{t("locked")}</p>
      {node.locked && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => store.change([{ type: "set", id: node.id, patch: { locked: false } }])}
        >
          {t("unlock")}
        </Button>
      )}
    </Section>
  );
}

/** 对齐按钮；spread 时再加上等距分布。 */
function Align({ spread = false }: { spread?: boolean }) {
  const store = useStore();
  const t = useTranslations("editor.props.alignTo");
  return (
    <div className="flex flex-wrap" role="group" aria-label={t("title")}>
      {ALIGNMENTS.map(([how, Icon]) => (
        <IconButton key={how} label={t(how)} onClick={() => align(store, how)}>
          <Icon size={16} aria-hidden />
        </IconButton>
      ))}
      {spread && (
        <>
          <IconButton label={t("spreadX")} onClick={() => distribute(store, "x")}>
            <AlignHorizontalDistributeCenter size={16} aria-hidden />
          </IconButton>
          <IconButton label={t("spreadY")} onClick={() => distribute(store, "y")}>
            <AlignVerticalDistributeCenter size={16} aria-hidden />
          </IconButton>
        </>
      )}
    </div>
  );
}

function Wrap() {
  const store = useStore();
  const t = useTranslations("editor");
  return (
    <Button
      variant="secondary"
      size="sm"
      title="Shift+A"
      onClick={() => wrapSelected(store, t("types.frame"))}
    >
      {t("props.layout.wrap")}
    </Button>
  );
}

function Actions({ order = false }: { order?: boolean }) {
  const store = useStore();
  const t = useTranslations("editor.props");
  return (
    <div className="grid grid-cols-2 gap-2">
      {order && (
        <>
          <Button variant="secondary" size="sm" onClick={() => arrange(store, 1)}>
            {t("bringForward")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => arrange(store, -1)}>
            {t("sendBackward")}
          </Button>
        </>
      )}
      <Button variant="secondary" size="sm" onClick={() => duplicateSelected(store)}>
        {t("duplicate")}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => removeSelected(store)}>
        {t("delete")}
      </Button>
    </div>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const t = useTranslations("editor.props");
  return (
    <Row label={t("name")}>
      <Draft
        value={value}
        maxLength={200}
        onInputText={(text) => {
          if (text.trim()) onChange(text.trim());
        }}
      />
    </Row>
  );
}

const GEOMETRY = ["x", "y", "width", "height"] as const;

interface GeometryProps {
  fields?: readonly (typeof GEOMETRY)[number][];
  box: Record<(typeof GEOMETRY)[number], number>;
  onChange: (patch: Partial<Record<(typeof GEOMETRY)[number], number>>, field: string) => void;
}

function Geometry({ fields = GEOMETRY, box, onChange }: GeometryProps) {
  const t = useTranslations("editor.props");
  return fields.map((field) => (
    <NumberField
      key={field}
      label={t(field)}
      value={box[field]}
      {...(field === "width" || field === "height" ? { min: 1 } : {})}
      onChange={(value) => onChange({ [field]: value }, field)}
    />
  ));
}

/** 宽高各自怎么定。填满要上级有自动布局，随内容要自己有。 */
function SizeModes({
  item,
  placed = false,
  onChange,
}: {
  item: { sizeX: Sizing; sizeY: Sizing };
  placed?: boolean;
  onChange: (field: "sizeX" | "sizeY", value: Sizing) => void;
}) {
  const t = useTranslations("editor.props.sizing");
  const allowed = { fixed: true, fill: placed, hug: isAutoLayout(item) };
  const options = SIZINGS.filter((value) => allowed[value]);
  if (options.length === 1) return null;
  return (["sizeX", "sizeY"] as const).map((field) => (
    <SelectField<Sizing>
      key={field}
      label={t(field)}
      value={allowed[item[field]] ? item[field] : "fixed"}
      options={options.map((value) => ({ value, label: t(`modes.${value}`) }))}
      onChange={(value) => onChange(field, value)}
    />
  ));
}

function ArtboardProps({ artboard }: { artboard: Artboard }) {
  const store = useStore();
  const t = useTranslations("editor.props");
  const { id } = artboard;
  const set = (patch: ArtboardPatch, field: string) =>
    store.change([{ type: "setArtboard", id, patch }], `prop:${id}:${field}`);
  return (
    <>
      <Section title={t("artboard")}>
        <NameField value={artboard.name} onChange={(name) => set({ name }, "name")} />
        <Geometry
          box={artboard}
          onChange={(patch, field) =>
            // 改过尺寸就不再是预设的设备了。
            set(
              "x" in patch || "y" in patch ? patch : { ...fixedSize(patch), device: "custom" },
              field,
            )
          }
        />
        <SizeModes
          item={artboard}
          onChange={(field, value) => {
            if (value !== "fill")
              set({ [field]: value, ...(value === "hug" && { device: "custom" }) }, field);
          }}
        />
        <ColorField
          label={t("background")}
          value={artboard.fill}
          onChange={(fill) => set({ fill }, "fill")}
        />
      </Section>
      <Layout item={artboard} set={set} />
      <Section title={t("artboard")}>
        <Actions />
      </Section>
    </>
  );
}

/** placed：位置由所在容器的自动布局来排，不能手动改。 */
function NodeProps({ node, placed }: { node: DesignNode; placed: boolean }) {
  const store = useStore();
  const t = useTranslations("editor.props");
  const types = useTranslations("editor.types");
  const { id } = node;
  const set = (patch: NodePatch, field: string) =>
    store.change([{ type: "set", id, patch }], `prop:${id}:${field}`);
  return (
    <>
      <Section title={types(node.type)}>
        <NameField value={node.name} onChange={(name) => set({ name }, "name")} />
        <Geometry
          box={node}
          onChange={(patch, field) => set(fixedSize(patch), field)}
          {...(placed ? { fields: ["width", "height"] as const } : {})}
        />
        <SizeModes
          item={node}
          placed={placed}
          onChange={(field, value) => set({ [field]: value }, field)}
        />
        {placed ? <p className="text-xs text-text-2">{t("placed")}</p> : <Align />}
      </Section>
      <Content node={node} set={set} />
      <Section title={t("fill")}>
        <OptionalColorField
          label={t("fill")}
          value={node.fill}
          initial="#e4e4e7"
          onChange={(fill) => set({ fill }, "fill")}
        />
        <OptionalColorField
          label={t("stroke")}
          value={node.stroke}
          initial="#18181b"
          onChange={(stroke) => set({ stroke }, "stroke")}
        />
        {node.stroke !== null && (
          <NumberField
            label={t("strokeWidth")}
            value={node.strokeWidth}
            min={0}
            max={1000}
            onChange={(strokeWidth) => set({ strokeWidth }, "strokeWidth")}
          />
        )}
        <NumberField
          label={t("radius")}
          value={node.radius}
          min={0}
          max={10000}
          onChange={(radius) => set({ radius }, "radius")}
        />
        <NumberField
          label={t("opacity")}
          value={Math.round(node.opacity * 100)}
          min={0}
          max={100}
          onChange={(percent) => set({ opacity: percent / 100 }, "opacity")}
        />
      </Section>
      <Section title={types(node.type)}>
        <Actions order />
      </Section>
    </>
  );
}

type LayoutFields = Pick<
  Container,
  "gap" | "paddingX" | "paddingY" | "justifyContent" | "alignItems"
>;

function Layout({
  item,
  set,
}: {
  item: Container;
  set: (patch: Partial<LayoutFields>, field: string) => void;
}) {
  const store = useStore();
  const t = useTranslations("editor.props.layout");
  return (
    <Section title={t("title")}>
      <SelectField
        label={t("direction")}
        value={item.layout}
        options={LAYOUTS.map((value) => ({ value, label: t(`directions.${value}`) }))}
        onChange={(layout) => setLayout(store, item, layout)}
      />
      {isAutoLayout(item) && (
        <>
          {(["gap", "paddingX", "paddingY"] as const).map((field) => (
            <NumberField
              key={field}
              label={t(field)}
              value={item[field]}
              min={0}
              max={LENGTH_MAX}
              onChange={(value) => set({ [field]: value }, field)}
            />
          ))}
          <SelectField
            label={t("justify")}
            value={item.justifyContent}
            options={JUSTIFY.map((value) => ({ value, label: t(`places.${value}`) }))}
            onChange={(justifyContent) => set({ justifyContent }, "justifyContent")}
          />
          <SelectField
            label={t("align")}
            value={item.alignItems}
            options={ALIGN_ITEMS.map((value) => ({ value, label: t(`places.${value}`) }))}
            onChange={(alignItems) => set({ alignItems }, "alignItems")}
          />
        </>
      )}
    </Section>
  );
}

/** 每种元素自己的内容。 */
function Content({
  node,
  set,
}: {
  node: DesignNode;
  set: (patch: NodePatch, field: string) => void;
}) {
  const t = useTranslations("editor.props");
  switch (node.type) {
    case "frame":
      return <Layout item={node} set={set} />;
    case "text":
    case "button":
    case "input":
      return (
        <Section title={t("typography")}>
          <TextAreaField
            label={t("text")}
            value={node.text}
            onChange={(text) => set({ text }, "text")}
          />
          <ColorField
            label={t("color")}
            value={node.color}
            onChange={(color) => set({ color }, "color")}
          />
          <NumberField
            label={t("fontSize")}
            value={node.fontSize}
            min={1}
            max={1000}
            onChange={(fontSize) => set({ fontSize }, "fontSize")}
          />
          <SelectField
            label={t("fontWeight")}
            value={String(node.fontWeight) as (typeof WEIGHTS)[number]}
            options={WEIGHTS.map((value) => ({ value, label: t(`weights.${value}`) }))}
            onChange={(value) =>
              set({ fontWeight: Number(value) as typeof node.fontWeight }, "fontWeight")
            }
          />
          <SelectField
            label={t("align")}
            value={node.align}
            options={ALIGNS.map((value) => ({ value, label: t(`aligns.${value}`) }))}
            onChange={(align) => set({ align }, "align")}
          />
        </Section>
      );
    case "image":
      return (
        <Section title={t("src")}>
          <Row label={t("src")}>
            <Draft
              type="url"
              value={node.src}
              maxLength={2048}
              placeholder={t("srcHint")}
              onInputText={(text) => {
                const src = text.trim();
                if (src === "" || (src.startsWith("https://") && URL.canParse(src)))
                  set({ src }, "src");
              }}
            />
          </Row>
          <Row label={t("alt")}>
            <Draft value={node.alt} maxLength={500} onInputText={(alt) => set({ alt }, "alt")} />
          </Row>
        </Section>
      );
    case "icon":
      return (
        <Section title={t("icon")}>
          <SelectField<IconName>
            label={t("icon")}
            value={node.icon}
            options={ICONS.map((value) => ({ value, label: value }))}
            onChange={(icon) => set({ icon }, "icon")}
          />
          <ColorField
            label={t("iconColor")}
            value={node.color}
            onChange={(color) => set({ color }, "color")}
          />
        </Section>
      );
  }
}
