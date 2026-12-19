import { z } from "zod";

export const workspaceSearchSchema = z.object({
  q: z.string().default("").catch(""),
  status: z.string().default("all").catch("all"),
  category: z.string().default("all").catch("all"),
  sort: z.string().default("name").catch("name"),
  direction: z.string().default("asc").catch("asc"),
  page: z.number().int().default(1).catch(1),
  view: z.string().default("cities").catch("cities"),
});

export type WorkspaceSearch = z.infer<typeof workspaceSearchSchema>;

export const defaultWorkspaceSearch: WorkspaceSearch = {
  q: "",
  status: "all",
  category: "all",
  sort: "name",
  direction: "asc",
  page: 1,
  view: "cities",
};
