import type { NodeType } from "@whimview/design-model";
import {
  Image,
  type LucideIcon,
  RectangleEllipsis,
  RectangleHorizontal,
  Square,
  Star,
  Type,
} from "lucide-react";

export const NODE_ICONS: Record<NodeType, LucideIcon> = {
  frame: Square,
  text: Type,
  button: RectangleHorizontal,
  input: RectangleEllipsis,
  image: Image,
  icon: Star,
};
