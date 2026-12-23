import type { StaticImageData } from "next/image";
import svg from "./mark.svg";

// Next 把 svg 的类型声明成 any，在这里收口。
export const mark = svg as StaticImageData;
