"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DragHud } from "@/components/ApartmentEditor";
import {
  apartmentTotal,
  arrangeApartment,
  makeRoom,
  planThumbnail,
  roomTotal,
  type AptRoom,
  type ApartmentState,
} from "@/lib/apartment";
import { assetPath } from "@/lib/asset";
import { CATALOG, getItem, safeStoreUrl } from "@/lib/catalog";
import { commandLabel, findRoom } from "@/lib/commands";
import {
  alternativesFor,
  canPlace,
  furnishApartment,
  furnishRoom,
  loosenRoom,
  placeNearOpening,
  roomWarnings,
  scoreRoom,
} from "@/lib/layout-intel";
import { fileToDataUrl } from "@/lib/photo";
import {
  aiAvailable as readAiAvailable,
  interpretPlannerCommand,
  listSavedApartments,
  openApartmentPlan,
  removeApartmentPlan,
  saveApartmentPlan,
} from "@/lib/planner-api";
import type { FitWarning } from "@/lib/plan-edit";
import type { AptRoomType, CatalogItem, StyleId } from "@/lib/types";
import type { PlanTool } from "@/components/PlanEditor";
import { APT_ROOM_LABEL, APT_ROOM_TYPES, STYLES, formatMnt } from "@/lib/types";

const ApartmentEditor = dynamic(() => import("@/components/ApartmentEditor"), {
  ssr: false,
  loading: () => <div className="scene-skeleton" />,
});

const PlanEditor = dynamic(() => import("@/components/PlanEditor"), {
  ssr: false,
  loading: () => <div className="scene-skeleton" />,
});

const DEFAULT_AREAS: Record<AptRoomType, number> = {
  living: 18,
  bedroom: 12,
  kitchen: 8,
  kids: 10,
  office: 9,
  bath: 4,
  corridor: 6,
  balcony: 3,
};

type Draft = { id: string; type: AptRoomType; areaM2: number; photo: string | null };
type Saved = { id: string; title: string; updatedAt: string; savedBy: string; editedBy: string; thumb: string };

function starter(count: number): Draft[] {
  const base: AptRoomType[] = ["living", "kitchen", "bath", "corridor", "bedroom", "kids", "balcony", "office"];
  return Array.from({ length: count }, (_, index) => {
    const type = base[index % base.length];
    return { id: Math.random().toString(36).slice(2, 10), type, areaM2: DEFAULT_AREAS[type], photo: null };
  });
}

function cloneRooms(rooms: AptRoom[]) {
  return rooms.map((room) => ({ ...room, items: room.items.map((item) => ({ ...item })), analysis: { ...room.analysis, openings: room.analysis.openings.map((opening) => ({ ...opening })) } }));
}

export default function StudioApp() {
  const [screen, setScreen] = useState<"create" | "studio" | "saved">("create");
  const [count, setCount] = useState(5);
  const [drafts, setDrafts] = useState<Draft[]>(() => starter(5));
  const [rooms, setRooms] = useState<AptRoom[]>([]);
  const [style, setStyle] = useState<StyleId>("scandi");
  const [budget, setBudget] = useState(8000000);
  const [title, setTitle] = useState("Манай байр");
  const [apartmentId, setApartmentId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [pendingCatalogId, setPendingCatalogId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [command, setCommand] = useState("");
  const [notice, setNotice] = useState("");
  const [hud, setHud] = useState<DragHud>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [aiOn, setAiOn] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [viewMode, setViewMode] = useState<"furnish" | "plan">("furnish");
  const [planTool, setPlanTool] = useState<PlanTool>("move");
  const [fitWarnings, setFitWarnings] = useState<FitWarning[]>([]);
  const past = useRef<AptRoom[][]>([]);
  const future = useRef<AptRoom[][]>([]);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  const total = apartmentTotal(rooms);
  const selectedRoom = rooms.find((room) => room.id === selectedRoomId) ?? null;
  const selectedItem = selectedRoom?.items.find((item) => item.instanceId === selectedItemId) ?? null;
  const selectedCatalog = selectedItem ? getItem(selectedItem.catalogId) : undefined;
  const scores = useMemo(() => rooms.map(scoreRoom), [rooms]);
  const warnings = selectedRoom ? roomWarnings(selectedRoom) : [];
  const catalogView = useMemo(() => {
    const text = query.trim().toLowerCase();
    return CATALOG.filter((item) => !text || item.name.toLowerCase().includes(text) || item.store.toLowerCase().includes(text));
  }, [query]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    const refreshAi = () => {
      void readAiAvailable().then(setAiOn).catch(() => setAiOn(false));
    };
    refreshAi();
    window.addEventListener("room-planner-key", refreshAi);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("room-planner-key", refreshAi);
    };
  }, []);

  function remember() {
    past.current.push(cloneRooms(roomsRef.current));
    if (past.current.length > 40) past.current.shift();
    future.current = [];
  }

  function undo() {
    const previous = past.current.pop();
    if (!previous) return;
    future.current.push(cloneRooms(roomsRef.current));
    setRooms(previous);
  }

  function redo() {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(cloneRooms(roomsRef.current));
    setRooms(next);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
      }
      if (event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function updateCount(next: number) {
    setCount(next);
    setDrafts(starter(next));
  }

  function generate(nextDrafts = drafts) {
    for (const draft of nextDrafts) {
      if (!Number.isFinite(draft.areaM2) || draft.areaM2 < 2 || draft.areaM2 > 80) {
        setNotice("Өрөө бүрийн талбай 2-оос 80 м² хооронд байна.");
        return;
      }
    }
    const made = nextDrafts.map((draft, index) => {
      const room = makeRoom(draft.type, draft.areaM2, index + 1);
      return { ...room, photo: draft.photo };
    });
    const planned = arrangeApartment(made);
    past.current = [];
    future.current = [];
    setRooms(planned);
    setSelectedRoomId(planned[0]?.id ?? null);
    setSelectedItemId(null);
    setScreen("studio");
    setViewMode("furnish");
    setFitWarnings([]);
    setNotice("3 хэмжээст байр бэлэн. Тавилгыг шүүгээнээс өрөө рүү чирнэ үү.");
  }

  function patchRoom(roomId: string, update: (room: AptRoom) => AptRoom) {
    setRooms((current) => current.map((room) => (room.id === roomId ? update(room) : room)));
  }

  function moveItem(roomId: string, itemId: string, pose: { x: number; z: number; rotation: number }) {
    patchRoom(roomId, (room) => ({
      ...room,
      items: room.items.map((item) => (item.instanceId === itemId ? { ...item, ...pose } : item)),
    }));
  }

  function dropItem(roomId: string, catalogId: string, pose: { x: number; z: number; rotation: number }) {
    const room = roomsRef.current.find((entry) => entry.id === roomId);
    const item = getItem(catalogId);
    if (!room || !item) return;
    if (!canPlace(room, item, pose)) {
      setNotice("Энэ байрлалд тавилга багтахгүй байна.");
      return;
    }
    remember();
    const placed = { instanceId: Math.random().toString(36).slice(2, 10), catalogId, ...pose };
    patchRoom(roomId, (current) => ({ ...current, items: [...current.items, placed] }));
    setSelectedRoomId(roomId);
    setSelectedItemId(placed.instanceId);
    setNotice(`${item.name}-г байрлууллаа.`);
  }

  function duplicateSelected() {
    if (!selectedRoom || !selectedItem || !selectedCatalog) return;
    const pose = { x: selectedItem.x + 0.35, z: selectedItem.z + 0.35, rotation: selectedItem.rotation };
    if (!canPlace(selectedRoom, selectedCatalog, pose)) {
      setNotice("Хувилах зай хүрэлцэхгүй байна.");
      return;
    }
    remember();
    const copy = { ...selectedItem, instanceId: Math.random().toString(36).slice(2, 10), ...pose };
    patchRoom(selectedRoom.id, (room) => ({ ...room, items: [...room.items, copy] }));
    setSelectedItemId(copy.instanceId);
  }

  function deleteSelected() {
    if (!selectedRoom || !selectedItemId) return;
    remember();
    patchRoom(selectedRoom.id, (room) => ({ ...room, items: room.items.filter((item) => item.instanceId !== selectedItemId) }));
    setSelectedItemId(null);
  }

  function swapSelected(next: CatalogItem) {
    if (!selectedRoom || !selectedItem) return;
    remember();
    patchRoom(selectedRoom.id, (room) => ({
      ...room,
      items: room.items.map((item) => (item.instanceId === selectedItem.instanceId ? { ...item, catalogId: next.id } : item)),
    }));
  }

  function autoFurnish(scope: "room" | "apartment") {
    remember();
    if (scope === "apartment") {
      setRooms(furnishApartment(roomsRef.current, style, budget));
      setNotice("Байрыг сонгосон загвар, төсвөөр тохижууллаа.");
      return;
    }
    if (!selectedRoom) return;
    const items = furnishRoom(selectedRoom, style, budget);
    patchRoom(selectedRoom.id, (room) => ({ ...room, items }));
    setNotice(`${selectedRoom.name}-г тохижууллаа.`);
  }

  async function runCommand() {
    const text = command.trim();
    if (!text) return;
    const context = rooms.map((room) => `${room.name} ${room.type} ${room.areaM2}м²`).join("; ");
    const parsed = aiOn ? await interpretPlannerCommand(text, context) : (await import("@/lib/commands")).parseCommand(text);
    if (parsed.action === "unknown") {
      setNotice(commandLabel(parsed));
      return;
    }
    remember();
    if (parsed.action === "furnish") {
      const limit = parsed.budgetMnt ?? budget;
      if (parsed.budgetMnt) setBudget(parsed.budgetMnt);
      if (parsed.roomType) {
        const room = findRoom(roomsRef.current, parsed.roomType, selectedRoomId);
        if (!room) {
          setNotice("Тохирох өрөө олдсонгүй.");
          return;
        }
        patchRoom(room.id, (current) => ({ ...current, items: furnishRoom(current, style, limit) }));
      } else {
        setRooms(furnishApartment(roomsRef.current, style, limit));
      }
      setNotice(commandLabel(parsed));
      return;
    }
    if (parsed.action === "loosen") {
      const room = findRoom(roomsRef.current, parsed.roomType, selectedRoomId);
      if (!room) return;
      patchRoom(room.id, (current) => ({ ...current, items: loosenRoom(current) }));
      setNotice(commandLabel(parsed));
      return;
    }
    const room = findRoom(roomsRef.current, parsed.roomType, selectedRoomId);
    if (!room) return;
    const placed = placeNearOpening(room, parsed.category, parsed.near ?? "window");
    if (!placed) {
      setNotice("Энэ тавилгыг заасан газарт байрлуулж чадсангүй.");
      return;
    }
    patchRoom(room.id, (current) => ({ ...current, items: [...current.items, placed] }));
    setSelectedRoomId(room.id);
    setSelectedItemId(placed.instanceId);
    setNotice(commandLabel(parsed));
  }

  async function savePlan() {
    if (rooms.length === 0) return;
    const state: ApartmentState = { title, style, rooms, budgetMnt: budget };
    const result = await saveApartmentPlan({ id: apartmentId, title, thumb: planThumbnail(rooms), state });
    if (!result.id) {
      setNotice(result.error || "Хадгалж чадсангүй.");
      return;
    }
    setApartmentId(result.id);
    setNotice("Байрны төлөвлөгөөг хадгаллаа.");
  }

  async function openSaved() {
    setSaved(await listSavedApartments());
    setScreen("saved");
  }

  async function loadPlan(id: string) {
    const data = await openApartmentPlan(id);
    if (!data) return;
    setApartmentId(data.id);
    setTitle(data.title);
    setStyle(data.state.style);
    setBudget(data.state.budgetMnt ?? 8000000);
    setRooms(data.state.rooms);
    setSelectedRoomId(data.state.rooms[0]?.id ?? null);
    setScreen("studio");
  }

  const alternatives = selectedCatalog ? alternativesFor(selectedCatalog) : [];
  const cheaper = alternatives.filter((item) => selectedCatalog && item.priceMnt < selectedCatalog.priceMnt).slice(0, 2);
  const pricier = alternatives.filter((item) => selectedCatalog && item.priceMnt > selectedCatalog.priceMnt).slice(-2);

  return (
    <div className="studio-shell">
      {screen === "create" ? (
        <section className="panel create-panel">
          <p className="eyebrow">Байрны төлөвлөгч</p>
          <h1>Байраа үүсгэнэ үү</h1>
          <p className="lede">Өрөөний тоо, төрөл, талбайг оруулна. Зураг заавал биш. Дараа нь 3 хэмжээст байранд шууд орно.</p>
          <label>
            Өрөөний тоо
            <input data-testid="room-count" type="range" min={1} max={8} value={count} onChange={(event) => updateCount(Number(event.target.value))} />
          </label>
          <p>{count} өрөө</p>
          <div className="room-drafts">
            {drafts.map((draft, index) => (
              <article key={draft.id} className="room-draft">
                <strong>{index + 1}-р өрөө</strong>
                <label>
                  Төрөл
                  <select
                    value={draft.type}
                    onChange={(event) => {
                      const type = event.target.value as AptRoomType;
                      setDrafts((current) => current.map((entry) => (entry.id === draft.id ? { ...entry, type, areaM2: DEFAULT_AREAS[type] } : entry)));
                    }}
                  >
                    {APT_ROOM_TYPES.map((entry) => (
                      <option key={entry.id} value={entry.id}>{APT_ROOM_LABEL[entry.id]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Талбай, м²
                  <input
                    value={draft.areaM2}
                    inputMode="decimal"
                    onChange={(event) => setDrafts((current) => current.map((entry) => (entry.id === draft.id ? { ...entry, areaM2: Number(event.target.value) } : entry)))}
                  />
                </label>
                <label className="ghost file-btn">
                  {draft.photo ? "Зураг солих" : "Зураг оруулах, заавал биш"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      void fileToDataUrl(file).then((photo) => {
                        setDrafts((current) => current.map((entry) => (entry.id === draft.id ? { ...entry, photo } : entry)));
                      });
                    }}
                  />
                </label>
              </article>
            ))}
          </div>
          {notice ? <p className="notice">{notice}</p> : null}
          <div className="actions">
            <button className="primary" data-testid="generate-apartment" onClick={() => generate()}>3 хэмжээст байр үүсгэх</button>
            <button
              className="ghost"
              onClick={() => {
                const one = starter(1);
                setCount(1);
                setDrafts(one);
                generate(one);
              }}
            >
              Нэг өрөөгөөр үүсгэх
            </button>
            <button className="ghost" onClick={() => void openSaved()}>Хадгалсан</button>
          </div>
        </section>
      ) : null}

      {screen === "studio" ? (
        <section className="studio">
          <header className="studio-bar">
            <div>
              <p className="eyebrow">3 хэмжээст байр</p>
              <h1>{title}</h1>
            </div>
            <div className="budget-card">
              <span>Нийт {formatMnt(total)}</span>
              <strong>{formatMnt(budget)}</strong>
              <input data-testid="budget-slider" type="range" min={500000} max={20000000} step={100000} value={budget} onChange={(event) => setBudget(Number(event.target.value))} />
              <span>{total > budget ? "Төсвөөс хэтэрсэн" : "Төсөвт багтаж байна"}</span>
            </div>
          </header>

          <div className="mode-switch" role="tablist" aria-label="Харагдац">
            <button className={viewMode === "furnish" ? "choice active" : "choice"} data-testid="furnish-mode" onClick={() => setViewMode("furnish")}>3 хэмжээст</button>
            <button className={viewMode === "plan" ? "choice active" : "choice"} data-testid="plan-mode" onClick={() => { setViewMode("plan"); setPendingCatalogId(null); }}>План засах</button>
          </div>

          <div className="studio-tools">
            <button className="ghost" onClick={undo}>Буцаах</button>
            <button className="ghost" onClick={redo}>Дахих</button>
            {viewMode === "furnish" ? (
              <>
                <button className="ghost" onClick={duplicateSelected} disabled={!selectedItem}>Хувилах</button>
                <button className="ghost" onClick={deleteSelected} disabled={!selectedItem}>Устгах</button>
                <button className="primary" onClick={() => autoFurnish("room")}>Энэ өрөөг тохижуулах</button>
                <button className="primary" data-testid="auto-furnish" onClick={() => autoFurnish("apartment")}>Байрыг тохижуулах</button>
              </>
            ) : (
              <>
                {([
                  ["move", "Зөөх"],
                  ["door", "Хаалга"],
                  ["window", "Цонх"],
                  ["passage", "Гарц"],
                  ["split", "Хуваах"],
                  ["merge", "Нийлүүлэх"],
                ] as [PlanTool, string][]).map(([id, label]) => (
                  <button key={id} className={planTool === id ? "choice active" : "choice"} data-testid={`plan-tool-${id}`} onClick={() => setPlanTool(id)}>{label}</button>
                ))}
              </>
            )}
            <button className="ghost" onClick={() => void savePlan()}>Хадгалах</button>
            <button className="ghost" onClick={() => setScreen("create")}>Шинээр үүсгэх</button>
          </div>

          <div className="choice-row">
            {STYLES.map((entry) => (
              <button key={entry.id} className={style === entry.id ? "choice active" : "choice"} onClick={() => setStyle(entry.id)}>{entry.label}</button>
            ))}
          </div>

          {notice ? <p className="notice">{notice}</p> : null}
          {hud ? (
            <p className="measure-hud">
              Хойд {hud.distances.north.toFixed(2)} м · Өмнөд {hud.distances.south.toFixed(2)} м · Баруун {hud.distances.west.toFixed(2)} м · Зүүн {hud.distances.east.toFixed(2)} м
            </p>
          ) : null}

          <div className="studio-stage">
            <div className="scene-wrap studio-scene view-stack">
              <div className={viewMode === "furnish" ? "view-layer is-active" : "view-layer is-away"} aria-hidden={viewMode !== "furnish"}>
                <ApartmentEditor
                  rooms={rooms}
                  selectedRoomId={selectedRoomId}
                  selectedItemId={selectedItemId}
                  pendingCatalogId={viewMode === "furnish" ? pendingCatalogId : null}
                  reducedMotion={reducedMotion}
                  active={viewMode === "furnish"}
                  onSelectRoom={setSelectedRoomId}
                  onSelectItem={(roomId, itemId) => {
                    setSelectedRoomId(roomId);
                    setSelectedItemId(itemId);
                  }}
                  onMoveItem={moveItem}
                  onDropItem={dropItem}
                  onGestureStart={remember}
                  onDragHud={setHud}
                  onPendingConsumed={() => setPendingCatalogId(null)}
                />
              </div>
              <div className={viewMode === "plan" ? "view-layer is-active" : "view-layer is-away"} aria-hidden={viewMode !== "plan"}>
                <PlanEditor
                  rooms={rooms}
                  selectedId={selectedRoomId}
                  tool={planTool}
                  reducedMotion={reducedMotion}
                  onSelect={setSelectedRoomId}
                  onGestureStart={remember}
                  onChange={(next, nextNotice, warnings) => {
                    setRooms(next);
                    setFitWarnings(warnings ?? []);
                    if (selectedRoomId && !next.some((room) => room.id === selectedRoomId)) setSelectedRoomId(next[0]?.id ?? null);
                    if (nextNotice) setNotice(nextNotice);
                    if (warnings?.length) setNotice(warnings.map((warning) => warning.text).join(" "));
                  }}
                />
              </div>
            </div>
            <aside className="studio-side">
              <h2>{selectedRoom ? selectedRoom.name : "Өрөө"}</h2>
              {selectedRoom ? <p>{formatMnt(roomTotal(selectedRoom))} · {selectedRoom.areaM2.toFixed(1)} м²</p> : null}
              {selectedCatalog ? (
                <div className="selected-card">
                  <strong>{selectedCatalog.name}</strong>
                  <span>{formatMnt(selectedCatalog.priceMnt)}</span>
                  <p className="fine">Бөмбөлгийг чирж эргүүлнэ. Утсан дээр хоёр хуруугаар эргүүлнэ.</p>
                  {cheaper.map((item) => (
                    <button key={item.id} className="ghost" onClick={() => swapSelected(item)}>Хямд: {item.name} · {formatMnt(item.priceMnt)}</button>
                  ))}
                  {pricier.map((item) => (
                    <button key={item.id} className="ghost" onClick={() => swapSelected(item)}>Үнэтэй: {item.name} · {formatMnt(item.priceMnt)}</button>
                  ))}
                </div>
              ) : null}
              {viewMode === "plan" ? <p className="fine">Өрөөг чирж зөөнө. Ирмэг ойртоход ханаараа наалдана. Салгахын тулд өрөөг холдуулна. Ирмэгийн бариулаар хэмжээг өөрчилнө.</p> : null}
              {fitWarnings.slice(0, 3).map((warning) => <p key={warning.text} className="warn">{warning.text}</p>)}
              {warnings.slice(0, 3).map((warning) => <p key={warning.text} className="warn">{warning.text}</p>)}
              <div className="score-list">
                {scores.map((score) => (
                  <article key={score.roomId}>
                    <strong>{score.name} · {score.score}</strong>
                    <span>{score.tips[0]}</span>
                  </article>
                ))}
              </div>
            </aside>
          </div>

          <form
            className="command-box"
            onSubmit={(event) => {
              event.preventDefault();
              void runCommand();
            }}
          >
            <input
              data-testid="command-box"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder="Жишээ: буйданг цонхны дэргэд тавь"
            />
            <button className="primary" type="submit">Гүйцэтгэх</button>
          </form>

          <div className={drawerOpen ? "catalog-drawer open" : "catalog-drawer"} hidden={viewMode === "plan"}>
            <button className="ghost" onClick={() => setDrawerOpen((value) => !value)}>{drawerOpen ? "Шүүгээг хаах" : "Тавилгын шүүгээ"}</button>
            {drawerOpen ? (
              <>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Тавилга хайх" />
                <div className="drawer-row">
                  {catalogView.map((item) => {
                    const href = safeStoreUrl(item.url);
                    return (
                      <article
                        key={item.id}
                        className="drawer-item"
                        data-testid="catalog-item"
                        onPointerDown={(event) => {
                          event.preventDefault();
                          setPendingCatalogId(item.id);
                        }}
                      >
                        <img src={assetPath(item.image)} alt={item.name} draggable={false} />
                        <strong>{item.name}</strong>
                        <span>{formatMnt(item.priceMnt)}</span>
                        {href ? <a href={href} target="_blank" rel="noreferrer">Дэлгүүр</a> : null}
                      </article>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {screen === "saved" ? (
        <section className="panel">
          <h1>Хадгалсан байр</h1>
          <div className="gallery">
            {saved.length === 0 ? <p>Хадгалсан байр одоогоор алга.</p> : null}
            {saved.map((entry) => (
              <article key={entry.id} className="gallery-card">
                <img src={entry.thumb} alt={entry.title} />
                <strong>{entry.title}</strong>
                <div className="actions">
                  <button className="primary" onClick={() => void loadPlan(entry.id)}>Нээх</button>
                  <button className="ghost" onClick={() => void removeApartmentPlan(entry.id).then(() => openSaved())}>Устгах</button>
                </div>
              </article>
            ))}
          </div>
          <button className="ghost" onClick={() => setScreen("create")}>Буцах</button>
        </section>
      ) : null}
    </div>
  );
}
