import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { groupRouteKey, LITTLE_ARDIA, RECENT, type LinkRouting, type RouteDestination } from "../../lib/linkRouting";
import { useBrowser, type BrowserState } from "../browser/store";
import { groupLabel } from "../pins/tabGrouping";
import { lastActiveProfile } from "../windows/small";

const APP = "Ardia";

export type DestinationOption = { value: string; title: string; separatorBefore?: boolean };

export const encodeDestination = (d: RouteDestination): string =>
  d.kind === "group" ? `group:${d.profileId}:${d.groupKey}` : d.kind === "recent" || !d.profileId ? d.kind : `${d.kind}:${d.profileId}`;

export function decodeDestination(value: string): RouteDestination {
  if (value === "recent") return RECENT;
  if (value === "little") return LITTLE_ARDIA;
  const [kind, profileId = "", ...rest] = value.split(":");
  if (kind === "little") return { kind: "little", profileId };
  return kind === "group" ? { kind: "group", profileId, groupKey: rest.join(":") } : { kind: "profile", profileId };
}

type DestinationWorld = Pick<BrowserState, "profiles" | "profileOrder" | "groups" | "parkedPins" | "tabs"> & { routing: LinkRouting };

const littleProfilesInUse = (routing: LinkRouting): Set<string> =>
  new Set([routing.defaultDestination, ...routing.routes.map((r) => r.destination)].flatMap((d) => (d.kind === "little" && d.profileId ? [d.profileId] : [])));

function destinationOptions(s: DestinationWorld): DestinationOption[] {
  const several = s.profileOrder.length > 1;
  const options: DestinationOption[] = [];
  for (const profileId of s.profileOrder) {
    const profile = s.profiles[profileId];
    if (!profile) continue;
    options.push({ value: encodeDestination({ kind: "profile", profileId }), title: profile.name, separatorBefore: options.length > 0 });
    const seen = new Set<string>();
    const groups = Object.values(s.groups)
      .filter((g) => g.profileId === profileId)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.createdAt - b.createdAt);
    for (const g of groups) {
      const key = groupRouteKey(g);
      if (seen.has(key)) continue;
      seen.add(key);
      const name = groupLabel(s, g);
      options.push({ value: encodeDestination({ kind: "group", profileId, groupKey: key }), title: several ? `${name} (${profile.name})` : name });
    }
    for (const g of s.parkedPins[profileId]?.groups ?? []) {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      const name = g.name || "Tab Group";
      options.push({ value: encodeDestination({ kind: "group", profileId, groupKey: g.id }), title: several ? `${name} (${profile.name})` : name });
    }
  }
  options.push({ value: "recent", title: "Most Recent Profile", separatorBefore: true }, { value: "little", title: several ? `Little ${APP} (Current Profile)` : `Little ${APP}` });
  const inUse = littleProfilesInUse(s.routing);
  for (const profileId of s.profileOrder) {
    const profile = s.profiles[profileId];
    if (profile && (several || inUse.has(profileId))) options.push({ value: encodeDestination({ kind: "little", profileId }), title: `Little ${APP} (${profile.name})` });
  }
  return options;
}

export const withCurrentDestination = (options: DestinationOption[], current: RouteDestination): DestinationOption[] => {
  const value = encodeDestination(current);
  if (options.some((o) => o.value === value)) return options;
  const title = current.kind === "group" ? "A closed tab group" : current.kind === "little" ? `Little ${APP} (a deleted profile)` : "A deleted profile";
  return [{ value, title }, ...options];
};

export const useLinkRouting = (): LinkRouting => useBrowser((s) => s.settings.linkRouting);

export function useDestinationOptions(): DestinationOption[] {
  const world = useBrowser(
    useShallow((s): DestinationWorld => ({ profiles: s.profiles, profileOrder: s.profileOrder, groups: s.groups, parkedPins: s.parkedPins, tabs: s.tabs, routing: s.settings.linkRouting })),
  );
  return useMemo(() => destinationOptions(world), [world]);
}

export const useRecentProfileId = (): string => useBrowser(lastActiveProfile);
