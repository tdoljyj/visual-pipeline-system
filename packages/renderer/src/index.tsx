import type { Artboard, DesignNode, IconName, NodeOf } from "@whimview/design-model";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleUser,
  Heart,
  House,
  Image,
  type LucideIcon,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings,
  Share2,
  ShoppingCart,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { type CSSProperties, memo } from "react";

/** 设计稿里能选的图标。 */
export const icons: Record<IconName, LucideIcon> = {
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  bell: Bell,
  calendar: Calendar,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-right": ChevronRight,
  "circle-user": CircleUser,
  heart: Heart,
  house: House,
  image: Image,
  mail: Mail,
  "map-pin": MapPin,
  menu: Menu,
  "message-circle": MessageCircle,
  phone: Phone,
  plus: Plus,
  search: Search,
  settings: Settings,
  share: Share2,
  "shopping-cart": ShoppingCart,
  star: Star,
  trash: Trash2,
  x: X,
};

type TextNode = NodeOf<"text" | "button" | "input">;

/** 文字的排版；编辑器里改字的输入框也用它，改的时候字不会跳。 */
export function textStyle(node: TextNode): CSSProperties {
  return {
    color: node.color,
    fontSize: node.fontSize,
    fontWeight: node.fontWeight,
    lineHeight: 1.5,
    textAlign: node.align,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  };
}

const JUSTIFY = { left: "flex-start", center: "center", right: "flex-end" } as const;

function boxStyle(node: DesignNode): CSSProperties {
  return {
    position: "absolute",
    left: node.x,
    top: node.y,
    width: node.width,
    height: node.height,
    boxSizing: "border-box",
    opacity: node.opacity,
    borderRadius: node.radius,
    ...(node.fill && { background: node.fill }),
    // 用 outline 画描边：不占位置，里面的元素不会被挤动，也能盖在图片上面。
    ...(node.stroke &&
      node.strokeWidth > 0 && {
        outline: `${String(node.strokeWidth)}px solid ${node.stroke}`,
        outlineOffset: -node.strokeWidth,
      }),
  };
}

const NodeView = memo(function NodeView({ node }: { node: DesignNode }) {
  if (node.hidden) return null;
  const style = boxStyle(node);
  const id = { "data-node-id": node.id };
  switch (node.type) {
    case "frame":
      return (
        <div {...id} style={{ ...style, overflow: "hidden" }}>
          <Nodes nodes={node.children} />
        </div>
      );
    case "text":
      return (
        <div {...id} style={{ ...style, ...textStyle(node) }}>
          {node.text}
        </div>
      );
    case "button":
    case "input":
      return (
        <div
          {...id}
          style={{
            ...style,
            ...textStyle(node),
            display: "flex",
            alignItems: "center",
            justifyContent: JUSTIFY[node.align],
            padding: "0 12px",
            overflow: "hidden",
          }}
        >
          {node.text}
        </div>
      );
    case "image":
      return (
        <div {...id} style={{ ...style, overflow: "hidden" }}>
          {node.src && (
            <img
              src={node.src}
              alt={node.alt}
              draggable={false}
              // 不把设计稿的地址告诉图片所在的网站。
              referrerPolicy="no-referrer"
              style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
            />
          )}
        </div>
      );
    case "icon": {
      const Icon = icons[node.icon];
      return (
        <div {...id} style={{ ...style, color: node.color }}>
          <Icon width="100%" height="100%" aria-hidden />
        </div>
      );
    }
  }
});

const Nodes = ({ nodes }: { nodes: DesignNode[] }) =>
  nodes.map((node) => <NodeView key={node.id} node={node} />);

/** 把一块画板画成网页元素。编辑器、预览、分享都用它，只画数据，不执行设计稿里的任何代码。 */
export const ArtboardView = memo(function ArtboardView({ artboard }: { artboard: Artboard }) {
  return (
    <div
      data-artboard-id={artboard.id}
      style={{
        position: "relative",
        width: artboard.width,
        height: artboard.height,
        overflow: "hidden",
        background: artboard.fill,
      }}
    >
      <Nodes nodes={artboard.children} />
    </div>
  );
});
