import { pino } from "pino";
import { z } from "zod";

export const logger = pino({
  level: z.enum(["debug", "info", "warn", "error"]).catch("info").parse(process.env["LOG_LEVEL"]),
  base: { service: "web" },
});
