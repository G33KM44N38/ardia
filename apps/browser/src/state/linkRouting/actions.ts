import { setLinkRoutes } from "../../platform/pageOptions";
import { groupRouteKey, type LinkPlacement } from "../../lib/linkRouting";
import { focus, openWindow } from "../browser/actions";
import { useBrowser, type BrowserState } from "../browser/store";
import type { Disposition } from "../omnibox/openFromBar";
import type { AdoptId, NewTabTarget } from "../browser/types";
import { openAtNewTabTarget } from "../omnibox/newTabBar";
import { isRegularWindow, isSmall, mainWindowFor } from "../windows/small";
import { adoptOf, navigationOf } from "../tabs/pageSession";
import { gateOpening, settleOpening, type OpeningContext } from "../tabs/openingGate";
import { pageLinkRoutes, placeLinkFromProfile } from "./placement";

const store = () => useBrowser.getState();

export type RoutedOpen = {
  url: string;
  how: "foreground" | "background" | "window";
  from?: { windowId: string; tabId?: string };
  adoptId?: AdoptId;
  pointer?: [number, number];
  gated?: boolean;
  via?: OpeningContext["via"];
};

export function openAtPlacement(placement: LinkPlacement, open: RoutedOpen): string | undefined {
  if (!open.gated) {
    const context: OpeningContext = { tabId: open.from?.tabId ?? null, windowId: open.from?.windowId ?? null, profileId: placement.profileId, via: open.via ?? "typed" };
    return settleOpening(gateOpening(open.url, context, null), null, (verdict) =>
      verdict && "cancel" in verdict ? undefined : openAtPlacement(placement, { ...open, url: verdict?.url ?? open.url, gated: true }),
    );
  }
  const background = open.how === "background";
  if (placement.kind === "little") {
    store().createWindow({ kind: "small", url: open.url, profileId: placement.profileId, adoptId: open.adoptId, linkPointer: open.pointer, background });
    return undefined;
  }
  const s = store();
  const { profileId } = placement;
  const fromMain = open.from && isRegularWindow(s.windows[open.from.windowId]) ? open.from.windowId : undefined;
  const groupHome = placement.kind === "group" ? groupWindow(s, profileId, placement.groupKey) : undefined;
  let target = open.how === "window" || (placement.kind === "group" && !groupHome) ? undefined : (groupHome ?? fromMain ?? mainWindowFor(s, profileId));
  let tabId: string;
  const blank = target ? blankTabOf(s, target, profileId) : undefined;
  if (!target) {
    target = openWindow({ url: open.url, profileId, adoptId: open.adoptId, background });
    tabId = store().windows[target]?.activeTabIds[profileId] ?? "";
  } else if (blank && !open.adoptId && !background) {
    s.navigate(blank, open.url, { gated: open.gated });
    tabId = blank;
  } else {
    const openerId = open.from?.tabId && s.tabs[open.from.tabId]?.profileId === profileId && s.tabs[open.from.tabId]?.windowId === target ? open.from.tabId : undefined;
    tabId = s.newTab(target, { url: open.url, profileId, adoptId: open.adoptId, background, openerId, gated: open.gated });
    if (blank && !background) store().closeTab(blank);
  }
  if (placement.kind === "group" && tabId) joinGroup(tabId, profileId, placement.groupKey);
  if (!background && target !== open.from?.windowId) focus(target);
  return target;
}

function blankTabOf(s: BrowserState, windowId: string, profileId: string): string | undefined {
  const w = s.windows[windowId];
  const only = w && w.tabIds.length === 1 ? s.tabs[w.tabIds[0]!] : undefined;
  return only && !only.url && !navigationOf(only) && !adoptOf(only) && only.profileId === profileId && !s.windowUi[windowId]?.panel.open ? only.id : undefined;
}

function groupWindow(s: BrowserState, profileId: string, groupKey: string): string | undefined {
  const copies = Object.values(s.groups).filter((g) => g.profileId === profileId && groupRouteKey(g) === groupKey);
  const order = [...new Set([...s.ui.focusOrder, ...s.windowOrder])];
  return order.find((id) => copies.some((g) => g.windowId === id)) ?? copies[0]?.windowId;
}

function joinGroup(tabId: string, profileId: string, groupKey: string) {
  const s = store();
  const tab = s.tabs[tabId];
  if (!tab) return;
  const group = Object.values(s.groups).find((g) => g.windowId === tab.windowId && g.profileId === profileId && groupRouteKey(g) === groupKey);
  if (!group) return;
  s.addTabsToGroup(group.id, [tabId]);
  if (group.collapsed) store().updateGroup(group.id, { collapsed: false });
}

export function routeTypedUrl(url: string, from: { windowId: string; tabId?: string; disposition: Disposition; newTab?: NewTabTarget }): boolean {
  const s = store();
  const w = s.windows[from.windowId];
  if (!w || w.kind === "private") return false;
  const profileId = (from.tabId ? s.tabs[from.tabId]?.profileId : undefined) ?? w.profileId;
  const source = { windowId: w.id, tabId: from.tabId };
  if (!placeLinkFromProfile(s, url, profileId, source)) return false;
  s.closePanel(from.windowId);
  const how = from.disposition === "newWindow" ? "window" : "foreground";
  const context: OpeningContext = { tabId: from.tabId ?? null, windowId: w.id, profileId, via: "typed" };
  const key = from.tabId && from.disposition === "current" ? `tab:${from.tabId}` : null;
  settleOpening(gateOpening(url, context, key), key, (verdict) => {
    if (verdict && "cancel" in verdict) return;
    const target = verdict?.url ?? url;
    const now = store();
    const open: RoutedOpen = { url: target, how, from: isSmall(now, w.id) ? undefined : source, gated: true };
    const placement = placeLinkFromProfile(now, target, profileId, source);
    if (placement) return void openAtPlacement(placement, open);
    if (from.tabId && from.disposition === "current") return now.navigate(from.tabId, target, { userInitiated: true, gated: true });
    if (from.newTab && from.disposition !== "newWindow" && now.windows[w.id]?.profileId === profileId) return openAtNewTabTarget(w.id, from.newTab, target, true);
    openAtPlacement({ kind: "profile", profileId }, open);
  });
  return true;
}

let started = false;
const FIRST_RETRY_MS = 250;
const LAST_RETRY_MS = 30_000;

export function startLinkRouting() {
  if (started) return;
  started = true;
  let sent = "";
  let wanted = "";
  let request = 0;
  let retryMs = FIRST_RETRY_MS;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const sync = () => {
    const routes = pageLinkRoutes(store());
    const json = JSON.stringify(routes);
    if (json === sent) return;
    clearTimeout(retry);
    if (json !== wanted) {
      wanted = json;
      retryMs = FIRST_RETRY_MS;
    }
    sent = json;
    const current = ++request;
    setLinkRoutes(routes).catch(() => {
      if (current !== request) return;
      sent = "";
      retry = setTimeout(sync, retryMs);
      retryMs = Math.min(retryMs * 2, LAST_RETRY_MS);
    });
  };
  sync();
  useBrowser.subscribeTo(["settings", "profiles", "groups", "parkedPins", "windows", "windowOrder", "ui"], sync);
}
