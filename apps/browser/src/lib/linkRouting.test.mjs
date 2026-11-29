import assert from "node:assert/strict";
import { test } from "node:test";

const { DEFAULT_LINK_ROUTING, LITTLE_ARDIA, RECENT, normalizeLinkRouting, placeExternalLink, placeLinkFrom, routeMatches, withRouteMoved } = await import("./linkRouting.ts");

const route = (id, match, pattern, destination) => ({ id, match, pattern, destination });
const work = { kind: "profile", profileId: "work" };
const home = { kind: "profile", profileId: "home" };
const inbox = { kind: "group", profileId: "work", groupKey: "g-inbox" };

const world = {
  recentProfileId: "home",
  hasProfile: (id) => id === "home" || id === "work",
  hasGroup: (profileId, key) => profileId === "work" && key === "g-inbox",
};

test("contains matches anywhere in the URL, case-insensitively, and never a non-web URL", () => {
  const r = route("r", "contains", "GitHub.com", work);
  assert.equal(routeMatches(r, "https://github.com/mantrakp04/ardia"), true);
  assert.equal(routeMatches(r, "https://example.com/?next=https://github.com/x"), true);
  assert.equal(routeMatches(r, "https://gitlab.com/x"), false);
  assert.equal(routeMatches(r, "file:///Users/me/github.com.html"), false);
  assert.equal(routeMatches(route("r", "contains", "   ", work), "https://github.com"), false);
});

test("is equal to ignores the scheme, query, fragment, case and trailing slashes", () => {
  const r = route("r", "equals", "https://Linear.app/team/", work);
  assert.equal(routeMatches(r, "http://linear.app/team"), true);
  assert.equal(routeMatches(r, "https://linear.app/team/?utm=1#top"), true);
  assert.equal(routeMatches(r, "https://linear.app/team/issue-1"), false);
  assert.equal(routeMatches(r, "https://www.linear.app/team"), false);
  assert.equal(routeMatches(route("r", "equals", "x.com", work), "https://x.com/"), true);
});

test("links from other apps take the first matching route, skipping routes whose destination is gone, else the default", () => {
  const routing = {
    routes: [route("a", "contains", "x.com", { kind: "profile", profileId: "deleted" }), route("b", "contains", "x.com", inbox), route("c", "contains", ".com", work)],
    defaultDestination: LITTLE_ARDIA,
  };
  assert.deepEqual(placeExternalLink(routing, "https://x.com/a", world), { kind: "group", profileId: "work", groupKey: "g-inbox" });
  assert.deepEqual(placeExternalLink(routing, "https://ardia.com", world), { kind: "profile", profileId: "work" });
  assert.deepEqual(placeExternalLink(routing, "https://ardia.io", world), { kind: "little", profileId: "home" });
  assert.deepEqual(placeExternalLink({ routes: [], defaultDestination: RECENT }, "https://ardia.io", world), { kind: "profile", profileId: "home" });
  assert.deepEqual(placeExternalLink({ routes: [], defaultDestination: { kind: "profile", profileId: "deleted" } }, "https://ardia.io", world), {
    kind: "profile",
    profileId: "home",
  });
});

test("a link from a page or the address bar routes only to another place; Little Ardia keeps the source profile", () => {
  const routing = { routes: [route("a", "contains", "x.com", home), route("b", "contains", "y.com", inbox), route("c", "contains", "z.com", LITTLE_ARDIA)], defaultDestination: work };
  assert.equal(placeLinkFrom(routing, "https://x.com", world, "home"), null);
  assert.deepEqual(placeLinkFrom(routing, "https://x.com", world, "work"), { kind: "profile", profileId: "home" });
  assert.deepEqual(placeLinkFrom(routing, "https://y.com", world, "work"), { kind: "group", profileId: "work", groupKey: "g-inbox" });
  assert.deepEqual(placeLinkFrom(routing, "https://z.com", world, "work"), { kind: "little", profileId: "work" });
  assert.equal(placeLinkFrom(routing, "https://nothing.dev", world, "home"), null);
  assert.equal(placeLinkFrom({ routes: [route("r", "contains", "x.com", RECENT)], defaultDestination: work }, "https://x.com", world, "home"), null);
});

test("Little Ardia in a chosen profile opens there from anywhere, and a default whose profile is gone falls back to Little Ardia", () => {
  const littleWork = { kind: "little", profileId: "work" };
  const routing = { routes: [route("a", "contains", "x.com", littleWork), route("b", "contains", "y.com", { kind: "little", profileId: "deleted" })], defaultDestination: littleWork };
  assert.deepEqual(placeExternalLink(routing, "https://x.com", world), { kind: "little", profileId: "work" });
  assert.deepEqual(placeExternalLink(routing, "https://ardia.io", world), { kind: "little", profileId: "work" });
  assert.deepEqual(placeLinkFrom(routing, "https://x.com", world, "home"), { kind: "little", profileId: "work" });
  assert.equal(placeLinkFrom(routing, "https://y.com", world, "home"), null);
  assert.deepEqual(placeExternalLink({ routes: [], defaultDestination: { kind: "little", profileId: "deleted" } }, "https://ardia.io", world), { kind: "little", profileId: "home" });
});

test("saved routing is normalized: malformed routes and duplicate ids drop, an unknown default becomes Little Ardia", () => {
  assert.deepEqual(normalizeLinkRouting(undefined), DEFAULT_LINK_ROUTING);
  assert.deepEqual(normalizeLinkRouting({ routes: "nope", defaultDestination: { kind: "space" } }), DEFAULT_LINK_ROUTING);
  const saved = {
    routes: [
      route("a", "contains", "x.com", work),
      route("a", "equals", "dup", work),
      route("b", "regex", "x", work),
      { id: "c", match: "contains", pattern: "y", destination: { kind: "group", profileId: "work" } },
      route("d", "equals", "", { kind: "recent", extra: 1 }),
      route("e", "contains", "z", { kind: "little", profileId: "work" }),
      route("f", "contains", "z", { kind: "little", profileId: "" }),
    ],
    defaultDestination: { kind: "profile", profileId: "work" },
  };
  assert.deepEqual(normalizeLinkRouting(saved), {
    routes: [route("a", "contains", "x.com", work), route("d", "equals", "", RECENT), route("e", "contains", "z", { kind: "little", profileId: "work" })],
    defaultDestination: work,
  });
});

test("saved routing keeps the first 512 routes, as many as pages can match", () => {
  const many = Array.from({ length: 600 }, (_, i) => route(`r${i}`, "contains", `site${i}.example`, work));
  const kept = normalizeLinkRouting({ routes: many, defaultDestination: RECENT }).routes;
  assert.equal(kept.length, 512);
  assert.equal(kept.at(-1).id, "r511");
});

test("moving a route swaps it with its neighbour and stops at the ends", () => {
  const routing = { routes: [route("a", "contains", "a", work), route("b", "contains", "b", work)], defaultDestination: RECENT };
  assert.deepEqual(withRouteMoved(routing, "b", -1).routes.map((r) => r.id), ["b", "a"]);
  assert.equal(withRouteMoved(routing, "a", -1), routing);
  assert.equal(withRouteMoved(routing, "b", 1), routing);
});

const { useBrowser } = await import("../state/browser/store.ts");
const { pageLinkRoutes } = await import("../state/linkRouting/placement.ts");
const { parseSession, SESSION_VERSION } = await import("../state/session/savedSession.ts");
const S = () => useBrowser.getState();

const forkSession = (settings, settingsMeta) => JSON.stringify({ version: SESSION_VERSION, settings, settingsMeta, windows: [], windowOrder: [], tabs: [], groups: [], splits: [], closedTabs: [], closedWindows: [] });

test("an Ardia Fork session keeps its routes: a non-Little Ardia default turns the Little Ardia switch off, untouched unread counts take the new default, and a saved switch wins", () => {
  const saved = { routes: [route("a", "contains", "x.com", { kind: "profile", profileId: "default" })], defaultDestination: RECENT };
  const recent = parseSession(forkSession({ appearance: "dark", showUnreadCounts: true, linkRouting: saved }, { chosen: ["appearance", "linkRouting"], inferred: [] }));
  assert.deepEqual(recent.settings, { appearance: "dark", linkRouting: saved, openLinksInLittleArdia: false });
  assert.deepEqual(recent.settingsMeta, { chosen: ["appearance", "linkRouting", "openLinksInLittleArdia"], inferred: [] });

  const little = parseSession(forkSession({ showUnreadCounts: true, linkRouting: DEFAULT_LINK_ROUTING }, { chosen: ["showUnreadCounts"], inferred: [] }));
  assert.deepEqual(little.settings, { showUnreadCounts: true, linkRouting: DEFAULT_LINK_ROUTING });
  assert.deepEqual(little.settingsMeta, { chosen: ["showUnreadCounts"], inferred: [] });
  S().hydrate({ settings: little.settings, settingsMeta: little.settingsMeta });
  assert.equal(S().settings.openLinksInLittleArdia, true);

  const merged = parseSession(forkSession({ openLinksInLittleArdia: true, showUnreadCounts: true, linkRouting: saved }, { chosen: [], inferred: [] }));
  assert.deepEqual(merged.settings, { openLinksInLittleArdia: true, showUnreadCounts: true, linkRouting: saved });
  assert.deepEqual(parseSession(JSON.stringify({ version: SESSION_VERSION, settings: recent.settings, settingsMeta: recent.settingsMeta })).settings, recent.settings);
});

test("pages get the routes they can match on their own: patterns normalized, destinations reduced to a profile or none, dead routes left out", () => {
  S().hydrate({
    profiles: { default: { id: "default", name: "Personal", color: "plum", icon: null, createdAt: 0 }, work: { id: "work", name: "Work", color: "blue", icon: null, createdAt: 0 } },
    profileOrder: ["default", "work"],
    windows: {},
    tabs: {},
    settings: {
      linkRouting: {
        routes: [
          route("a", "contains", "  GitHub.com ", work),
          route("b", "equals", "https://Linear.app/team/?x#y", RECENT),
          route("c", "contains", "z.com", LITTLE_ARDIA),
          route("d", "contains", "gone.com", { kind: "profile", profileId: "gone" }),
          route("e", "contains", "", work),
        ],
        defaultDestination: RECENT,
      },
    },
  });
  assert.deepEqual(pageLinkRoutes(S()), [
    { match: "contains", pattern: "github.com", profile: "work" },
    { match: "equals", pattern: "linear.app/team", profile: "default" },
    { match: "contains", pattern: "z.com", profile: null },
  ]);
});

test("a link clicked inside its destination group or Little Ardia window is not a route, elsewhere it is", async () => {
  const { placeLinkFromProfile } = await import("../state/linkRouting/placement.ts");
  const inboxRoute = route("r", "contains", "mail.example", { kind: "group", profileId: "home", groupKey: "pin-inbox" });
  const littleRoute = route("l", "contains", "chat.example", { kind: "little" });
  const s = {
    profiles: { home: { id: "home" } },
    profileOrder: ["home"],
    settings: { defaultProfileId: "home", linkRouting: { routes: [inboxRoute, littleRoute], defaultDestination: RECENT } },
    groups: { g1: { id: "g1", profileId: "home", pinKey: "pin-inbox", windowId: "w1", tabIds: ["t-in"] } },
    parkedPins: {},
    windows: { w1: { id: "w1", profileId: "home", kind: "main" }, small: { id: "small", profileId: "home", kind: "small" } },
    windowOrder: ["w1"],
    ui: { lastProfileId: "home", focusOrder: ["w1"] },
  };
  assert.equal(placeLinkFromProfile(s, "https://mail.example/", "home", { windowId: "w1", tabId: "t-in" }), null);
  assert.deepEqual(placeLinkFromProfile(s, "https://mail.example/", "home", { windowId: "w1", tabId: "t-out" }), { kind: "group", profileId: "home", groupKey: "pin-inbox" });
  assert.equal(placeLinkFromProfile(s, "https://chat.example/", "home", { windowId: "small" }), null);
  assert.deepEqual(placeLinkFromProfile(s, "https://chat.example/", "home", { windowId: "w1" }), { kind: "little", profileId: "home" });
  const elsewhere = { ...s, profiles: { ...s.profiles, work: { id: "work" } }, settings: { ...s.settings, linkRouting: { routes: [route("l", "contains", "chat.example", { kind: "little", profileId: "work" })], defaultDestination: RECENT } } };
  assert.deepEqual(placeLinkFromProfile(elsewhere, "https://chat.example/", "home", { windowId: "small" }), { kind: "little", profileId: "work" });
});

test("the Open in menu round-trips Little Ardia with and without a chosen profile and names a deleted one", async () => {
  const { decodeDestination, encodeDestination, withCurrentDestination } = await import("../state/linkRouting/hooks.ts");
  for (const d of [LITTLE_ARDIA, { kind: "little", profileId: "work" }, RECENT, work, inbox]) assert.deepEqual(decodeDestination(encodeDestination(d)), d);
  assert.equal(encodeDestination(LITTLE_ARDIA), "little");
  assert.deepEqual(withCurrentDestination([], { kind: "little", profileId: "gone" }), [{ value: "little:gone", title: "Little Ardia (a deleted profile)" }]);
});

test("routes the page bridge refuses are sent again, later each time, until it takes them", async () => {
  const stub = await import("../test-native/index.ts");
  const { startLinkRouting } = await import("../state/linkRouting/actions.ts");
  stub.pageLinkRoutes.failNext = 2;
  S().hydrate({
    profiles: { default: { id: "default", name: "Personal", color: "plum", icon: null, createdAt: 0 }, work: { id: "work", name: "Work", color: "blue", icon: null, createdAt: 0 } },
    profileOrder: ["default", "work"],
    windows: {},
    tabs: {},
    settings: { linkRouting: { routes: [route("a", "contains", "github.com", work)], defaultDestination: RECENT } },
  });
  startLinkRouting();
  const settled = () => stub.pageLinkRoutes.failNext === 0 && JSON.stringify(stub.pageLinkRoutes.sent.at(-1)) === JSON.stringify([{ match: "contains", pattern: "github.com", profile: "work" }]);
  for (let i = 0; i < 300 && !settled(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(stub.pageLinkRoutes.failNext, 0);
  assert.deepEqual(stub.pageLinkRoutes.sent.at(-1), [{ match: "contains", pattern: "github.com", profile: "work" }]);
});

test("a routed click already at its destination opens the way its keys say: ⌘⇧ a foreground tab, a plain click in place", async () => {
  const { openFromPage } = await import("../state/tabs/openFromPage.ts");
  const { activeTabId } = await import("../state/browser/model.ts");
  S().hydrate({});
  const w = S().createWindow({ url: "https://a.example/" });
  const source = activeTabId(S(), w);
  const profileId = S().tabs[source].profileId;
  const group = S().groupTabs([source]);
  S().updateSettings({ linkRouting: { routes: [route("g", "contains", "mail.example", { kind: "group", profileId, groupKey: group })], defaultDestination: RECENT } });
  const page = { windowId: w, tabId: source, profileId };
  openFromPage({ url: "https://mail.example/tab", disposition: "foreground", opens: "tab", userGesture: true, routed: true }, page);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(S().tabs[source].page.nav?.url ?? S().tabs[source].url, "https://a.example/");
  assert.ok(Object.values(S().tabs).some((t) => t.url === "https://mail.example/tab" && t.id !== source));
  openFromPage({ url: "https://mail.example/here", disposition: "foreground", opens: "page", userGesture: true, routed: true }, page);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(S().tabs[source].page.nav?.url, "https://mail.example/here");
});

test("a new-tab bar URL whose slow hook answers after the window changed profile opens in the profile it was typed in", async () => {
  const { setOpeningGate } = await import("../state/tabs/openingGate.ts");
  const { routeTypedUrl } = await import("../state/linkRouting/actions.ts");
  S().hydrate({});
  const work = S().createProfile({ name: "Work" });
  const play = S().createProfile({ name: "Play" });
  S().updateSettings({ linkRouting: { routes: [route("r", "contains", "slow.example", { kind: "profile", profileId: work })], defaultDestination: RECENT } });
  const w = S().createWindow({ url: "https://a.example/" });
  const personal = S().windows[w].profileId;
  let answer;
  setOpeningGate((url) => (url.startsWith("https://slow.example/") ? new Promise((resolve) => (answer = resolve)) : null));
  try {
    assert.equal(routeTypedUrl("https://slow.example/x", { windowId: w, disposition: "current", newTab: { kind: "list" } }), true);
    S().switchProfile(w, play);
    answer({ url: "https://unrouted.example/" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const opened = Object.values(S().tabs).filter((x) => (x.page?.nav?.url ?? x.url) === "https://unrouted.example/");
    assert.deepEqual(opened.map((x) => x.profileId), [personal]);
  } finally {
    setOpeningGate(null);
  }
});

test("a typed URL's slow tab.opening answer loses to a newer navigation of the same tab", async () => {
  const { setOpeningGate } = await import("../state/tabs/openingGate.ts");
  const { routeTypedUrl } = await import("../state/linkRouting/actions.ts");
  const { activeTabId } = await import("../state/browser/model.ts");
  S().hydrate({});
  const work = S().createProfile({ name: "Work" });
  S().updateSettings({ linkRouting: { routes: [route("r", "contains", "slow.example", { kind: "profile", profileId: work })], defaultDestination: RECENT } });
  const w = S().createWindow({ url: "https://a.example/" });
  const t = activeTabId(S(), w);
  let answer;
  setOpeningGate((url) => (url.startsWith("https://slow.example/") ? new Promise((resolve) => (answer = resolve)) : null));
  try {
    assert.equal(routeTypedUrl("https://slow.example/x", { windowId: w, tabId: t, disposition: "current" }), true);
    S().navigate(t, "https://newer.example/", { userInitiated: true });
    answer({ url: "https://unrouted.example/" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(S().tabs[t].page.nav?.url, "https://newer.example/");
    assert.equal(Object.values(S().tabs).some((x) => x.url === "https://unrouted.example/"), false);
  } finally {
    setOpeningGate(null);
  }
});
