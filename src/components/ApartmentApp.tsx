"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import ApartmentPlan, { removeOpening } from "@/components/ApartmentPlan";
import { STATIC_EXPORT, assetPath } from "@/lib/asset";
import { CATALOG, PRICE_COLLECTED_ON, getItem, safeStoreUrl } from "@/lib/catalog";
import {
  apartmentTotal,
  arrangeApartment,
  makeRoom,
  planThumbnail,
  roomTotal,
  type AptRoom,
  type ApartmentState,
} from "@/lib/apartment";
import { collides, footprint } from "@/lib/geometry";
import { analyzeLocally, fileToDataUrl } from "@/lib/photo";
import { planLayout } from "@/lib/planner";
import {
  aiAvailable as readAiAvailable,
  analyzePhoto,
  listSavedApartments,
  openApartmentPlan,
  removeApartmentPlan,
  saveApartmentPlan,
} from "@/lib/planner-api";
import type { AptRoomType, CatalogItem, Category, PlacedItem, StyleId, ViewMode } from "@/lib/types";
import { APT_ROOM_LABEL, APT_ROOM_TYPES, CATEGORY_LABEL, STYLES, formatMnt, roomSize } from "@/lib/types";

const RoomScene = dynamic(() => import("@/components/RoomScene"), {
  ssr: false,
  loading: () => <div className="scene-skeleton" />,
});
const DollhouseScene = dynamic(() => import("@/components/DollhouseScene"), {
  ssr: false,
  loading: () => <div className="scene-skeleton" />,
});

type Step = "count" | "rooms" | "plan" | "style" | "home" | "saved";
type HomeView = "plan" | "dollhouse" | "room";

type GalleryItem = {
  id: string;
  title: string;
  updatedAt: string;
  savedBy: string;
  editedBy: string;
  thumb: string;
};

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

function starterTypes(count: number): AptRoomType[] {
  const base: AptRoomType[] = ["living", "kitchen", "bath", "corridor"];
  const extra: AptRoomType[] = ["bedroom", "kids", "bedroom", "balcony", "office"];
  const types = base.slice(0, Math.min(count, base.length));
  let index = 0;
  while (types.length < count) {
    types.push(extra[index % extra.length]);
    index += 1;
  }
  return types;
}

export default function ApartmentApp({ onRoomMode }: { onRoomMode: () => void }) {
  const [step, setStep] = useState<Step>("count");
  const [count, setCount] = useState(5);
  const [rooms, setRooms] = useState<AptRoom[]>([]);
  const [style, setStyle] = useState<StyleId>("scandi");
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [homeView, setHomeView] = useState<HomeView>("plan");
  const [flyToId, setFlyToId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tool, setTool] = useState<"move" | "door" | "window">("move");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("orbit");
  const [dropKey, setDropKey] = useState(0);
  const [category, setCategory] = useState<Category | "all">("all");
  const [title, setTitle] = useState("Манай байр");
  const [apartmentId, setApartmentId] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);

  const total = apartmentTotal(rooms);
  const editing = rooms.find((room) => room.id === editingId) ?? null;
  const selectedRoom = rooms.find((room) => room.id === selectedRoomId) ?? null;
  const selectedItem = editing?.items.find((item) => item.instanceId === selectedItemId) ?? null;
  const selectedCatalog = selectedItem ? getItem(selectedItem.catalogId) : undefined;
  const catalogView = useMemo(
    () => CATALOG.filter((item) => category === "all" || item.category === category),
    [category],
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    const refreshAi = () => {
      void readAiAvailable().then(setAiAvailable).catch(() => setAiAvailable(false));
    };
    refreshAi();
    window.addEventListener("room-planner-key", refreshAi);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("room-planner-key", refreshAi);
    };
  }, []);

  async function loadGallery() {
    setGallery(await listSavedApartments());
  }

  useEffect(() => {
    if (step === "saved") void loadGallery();
  }, [step]);

  useEffect(() => {
    const refresh = () => {
      if (step === "saved") void loadGallery();
    };
    window.addEventListener("room-planner-storage", refresh);
    return () => window.removeEventListener("room-planner-storage", refresh);
  }, [step]);

  function prepareRooms() {
    const next = starterTypes(count).map((type, index) => makeRoom(type, DEFAULT_AREAS[type], index + 1));
    setRooms(next);
    setStep("rooms");
    setNotice("Өрөө бүрийн төрөл, талбайг оруулна уу. Зураг заавал биш.");
  }

  function updateDraft(id: string, patch: Partial<AptRoom>) {
    setRooms((current) => current.map((room) => (room.id === id ? { ...room, ...patch } : room)));
  }

  async function attachPhoto(id: string, file: File) {
    setBusy("Зургийг бэлтгэж байна");
    try {
      const photo = await fileToDataUrl(file);
      const local = await analyzeLocally(photo);
      setRooms((current) =>
        current.map((room) =>
          room.id === id
            ? {
                ...room,
                photo,
                analysis: {
                  ...local,
                  aspectRatio: room.depthM / room.widthM,
                  openings: room.analysis.openings,
                },
              }
            : room,
        ),
      );
    } catch {
      setNotice("Зургийг уншиж чадсангүй.");
    } finally {
      setBusy(null);
    }
  }

  function buildPlan() {
    for (const room of rooms) {
      if (!Number.isFinite(room.areaM2) || room.areaM2 < 2 || room.areaM2 > 80) {
        setNotice("Өрөө бүрийн талбай 2-оос 80 м² хооронд байна.");
        return;
      }
    }
    const planned = arrangeApartment(rooms);
    setRooms(planned);
    setSelectedRoomId(planned[0]?.id ?? null);
    setStep("plan");
    setNotice("Улаанбаатарын ердийн байрны зохион байгуулалтаар төлөвлөгөөг гаргалаа. Өрөөг чирж, хэмжээг нь өөрчилж болно.");
  }

  async function furnishAll() {
    setBusy("Өрөө бүрт тавилга байрлуулж байна");
    try {
      const next: AptRoom[] = [];
      for (const room of rooms) {
        let analysis = room.analysis;
        if (room.photo && aiAvailable) {
          const data = await analyzePhoto(room.photo, room.areaM2);
          if (data.analysis) {
            analysis = {
              ...data.analysis,
              aspectRatio: room.depthM / room.widthM,
              openings: room.analysis.openings,
              source: "ai",
            };
          }
        }
        const items =
          room.type === "bath"
            ? []
            : planLayout({
                areaM2: room.widthM * room.depthM,
                analysis: { ...analysis, aspectRatio: room.depthM / room.widthM },
                roomType: room.type,
                style,
              });
        next.push({ ...room, analysis, items });
      }
      setRooms(next);
      setDropKey((value) => value + 1);
      setHomeView("dollhouse");
      setStep("home");
      setNotice(
        aiAvailable
          ? "Өрөө бүрийн тавилгыг байрлууллаа. Аль нэг өрөө рүү орж засаж болно."
          : STATIC_EXPORT
            ? "Тавилгыг дүрмийн төлөвлөгчөөр байрлууллаа. Зураг шинжлэхийн тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу."
            : "Тавилгыг дүрмийн төлөвлөгчөөр байрлууллаа. Зураг шинжлэх үйлчилгээ түлхүүр хүлээж байна.",
      );
    } finally {
      setBusy(null);
    }
  }

  function patchEditing(items: PlacedItem[]) {
    if (!editing) return;
    setRooms((current) => current.map((room) => (room.id === editing.id ? { ...room, items } : room)));
  }

  function moveItem(id: string, pose: { x: number; z: number; rotation: number }) {
    if (!editing) return;
    patchEditing(editing.items.map((item) => (item.instanceId === id ? { ...item, ...pose } : item)));
  }

  function rotateSelected(delta: number) {
    if (!editing || !selectedItem || !selectedCatalog) return;
    const size = roomSize(editing.widthM * editing.depthM, editing.depthM / editing.widthM);
    const rotation = selectedItem.rotation + delta;
    const others = editing.items
      .filter((item) => item.instanceId !== selectedItem.instanceId)
      .flatMap((item) => {
        const other = getItem(item.catalogId);
        if (!other || other.category === "rug" || selectedCatalog.category === "rug") return [];
        return [footprint(other, item)];
      });
    const candidate = footprint(selectedCatalog, { ...selectedItem, rotation });
    if (collides(candidate, others, size.widthM, size.lengthM)) {
      setNotice("Энэ байрлалд эргүүлэхэд зай хүрэлцэхгүй байна.");
      return;
    }
    moveItem(selectedItem.instanceId, { x: selectedItem.x, z: selectedItem.z, rotation });
  }

  function addItem(item: CatalogItem) {
    if (!editing) return;
    const placed: PlacedItem = {
      instanceId: Math.random().toString(36).slice(2, 10),
      catalogId: item.id,
      x: 0,
      z: 0,
      rotation: 0,
    };
    patchEditing([...editing.items, placed]);
    setSelectedItemId(placed.instanceId);
  }

  async function saveApartment() {
    if (rooms.length === 0) {
      setNotice("Эхлээд байрны төлөвлөгөөг гаргана уу.");
      return;
    }
    setBusy("Байрыг хадгалж байна");
    try {
      const state: ApartmentState = { title, style, rooms };
      const thumb = planThumbnail(rooms);
      const data = await saveApartmentPlan({ id: apartmentId, title, thumb, state });
      if (!data.id) {
        setNotice(data.error || "Хадгалж чадсангүй.");
        return;
      }
      setApartmentId(data.id);
      setNotice("Байрны төлөвлөгөөг хадгаллаа.");
      setStep("saved");
    } finally {
      setBusy(null);
    }
  }

  async function openApartment(id: string) {
    setBusy("Байрыг нээж байна");
    try {
      const data = await openApartmentPlan(id);
      if (!data) return;
      setApartmentId(data.id);
      setTitle(data.title);
      setStyle(data.state.style);
      setRooms(data.state.rooms);
      setCount(data.state.rooms.length);
      setStep("home");
      setHomeView("dollhouse");
    } finally {
      setBusy(null);
    }
  }

  async function deleteApartment(id: string) {
    const error = await removeApartmentPlan(id);
    if (error) {
      setNotice(error);
      return;
    }
    await loadGallery();
  }

  function enterRoom(id: string) {
    setFlyToId(id);
    setSelectedRoomId(id);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Хувийн хэрэглээ</p>
          <h1>Байрны төлөвлөгч</h1>
          <p className="lede">Бүхэл байрны өрөөнүүдийг байрлуулж, өрөө бүрийн тавилгыг төгрөгөөр тооцно.</p>
        </div>
        <div className="total-card">
          <span>Байрны нийт үнэ</span>
          <strong>{formatMnt(total)}</strong>
        </div>
      </header>

      <div className="mode-switch">
        <button className="choice" onClick={onRoomMode}>Нэг өрөө</button>
        <button className="choice active">Бүхэл байр</button>
      </div>

      {!aiAvailable ? (
        <p className="banner">
          {STATIC_EXPORT
            ? "Зураг шинжлэхийн тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу. Талбай, төлөвлөгөө, тавилгыг гараар үргэлжлүүлж болно."
            : "Зураг шинжлэх үйлчилгээ түлхүүр хүлээж байна. Талбай, төлөвлөгөө, тавилгыг гараар үргэлжлүүлж болно."}
        </p>
      ) : (
        <p className="banner">AI үйлчилгээ ашиглах үед оруулсан өрөөний зургийг шинжилгээнд илгээнэ.</p>
      )}
      {notice ? <p className="notice">{notice}</p> : null}
      {busy ? <div className="busy"><span />{busy}</div> : null}

      {step === "count" ? (
        <section className="panel form-stack">
          <h2>Өрөөний тоо</h2>
          <label>
            Өрөөний тоо
            <input
              type="range"
              min={3}
              max={8}
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
            />
          </label>
          <p>{count} өрөө. Дараа нь төрөл, талбайг тус бүрээр нь оруулна.</p>
          <div className="actions">
            <button className="primary" onClick={prepareRooms}>Өрөөнүүдээ оруулах</button>
            <button className="ghost" onClick={() => setStep("saved")}>Хадгалсан байр</button>
          </div>
        </section>
      ) : null}

      {step === "rooms" ? (
        <section className="panel form-stack">
          <h2>Өрөө бүрийн мэдээлэл</h2>
          <div className="room-drafts">
            {rooms.map((room) => (
              <article key={room.id} className="room-draft">
                <strong>{room.name}</strong>
                <label>
                  Төрөл
                  <select
                    value={room.type}
                    onChange={(event) => {
                      const type = event.target.value as AptRoomType;
                      updateDraft(room.id, { type, name: APT_ROOM_LABEL[type], areaM2: room.areaM2 || DEFAULT_AREAS[type] });
                    }}
                  >
                    {APT_ROOM_TYPES.map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Талбай, м²
                  <input
                    value={room.areaM2}
                    inputMode="decimal"
                    onChange={(event) => updateDraft(room.id, { areaM2: Number(event.target.value) })}
                  />
                </label>
                <label className="ghost file-btn">
                  {room.photo ? "Зураг солих" : "Зураг оруулах, заавал биш"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void attachPhoto(room.id, file);
                    }}
                  />
                </label>
                {room.photo ? <img src={room.photo} alt={room.name} /> : null}
              </article>
            ))}
          </div>
          <button className="primary" onClick={buildPlan}>Төлөвлөгөө гаргах</button>
        </section>
      ) : null}

      {step === "plan" ? (
        <section className="workspace">
          <div className="scene-wrap plan-wrap">
            <ApartmentPlan
              rooms={rooms}
              selectedId={selectedRoomId}
              tool={tool}
              onSelect={setSelectedRoomId}
              onChange={setRooms}
            />
          </div>
          <aside className="side form-stack">
            <h2>2 хэмжээст төлөвлөгөө</h2>
            <p className="fine">Өрөөг чирж зөөнө. Баруун доод булангаас хэмжээг өөрчилнө. Хаалга, цонхыг ханан дээр дарж нэмнэ.</p>
            <div className="choice-row">
              <button className={tool === "move" ? "choice active" : "choice"} onClick={() => setTool("move")}>Зөөх</button>
              <button className={tool === "door" ? "choice active" : "choice"} onClick={() => setTool("door")}>Хаалга</button>
              <button className={tool === "window" ? "choice active" : "choice"} onClick={() => setTool("window")}>Цонх</button>
            </div>
            {selectedRoom ? (
              <div className="selected-card">
                <strong>{selectedRoom.name}</strong>
                <span>{selectedRoom.widthM.toFixed(2)} × {selectedRoom.depthM.toFixed(2)} м · {selectedRoom.areaM2.toFixed(1)} м²</span>
                <button
                  className="ghost"
                  onClick={() => {
                    const last = selectedRoom.analysis.openings.at(-1);
                    if (last) setRooms(removeOpening(rooms, selectedRoom.id, last.id));
                  }}
                >
                  Сүүлийн нээлхийг хасах
                </button>
              </div>
            ) : null}
            <button className="primary" onClick={() => setStep("style")}>Загвар сонгох</button>
          </aside>
        </section>
      ) : null}

      {step === "style" ? (
        <section className="panel form-stack">
          <h2>Интерьерийн загвар</h2>
          <div className="style-grid">
            {STYLES.map((entry) => (
              <button
                key={entry.id}
                className={style === entry.id ? "style-card active" : "style-card"}
                onClick={() => setStyle(entry.id)}
              >
                <strong>{entry.label}</strong>
                <span>{entry.hint}</span>
              </button>
            ))}
          </div>
          <button className="primary" onClick={() => void furnishAll()}>Байрыг тавилгажуулах</button>
        </section>
      ) : null}

      {step === "home" ? (
        <section className="workspace">
          <div className="scene-wrap">
            {homeView === "plan" ? (
              <ApartmentPlan
                rooms={rooms}
                selectedId={selectedRoomId}
                tool={tool}
                onSelect={setSelectedRoomId}
                onChange={setRooms}
              />
            ) : null}
            {homeView === "dollhouse" ? (
              <DollhouseScene
                rooms={rooms}
                selectedId={selectedRoomId}
                reducedMotion={reducedMotion}
                flyToId={flyToId}
                onSelect={enterRoom}
                onArrived={(id) => {
                  setFlyToId(null);
                  setEditingId(id);
                  setHomeView("room");
                  setSelectedItemId(null);
                }}
              />
            ) : null}
            {homeView === "room" && editing ? (
              <RoomScene
                areaM2={editing.widthM * editing.depthM}
                analysis={{ ...editing.analysis, aspectRatio: editing.depthM / editing.widthM }}
                items={editing.items}
                selectedId={selectedItemId}
                view={view}
                dropKey={dropKey}
                reducedMotion={reducedMotion}
                onSelect={setSelectedItemId}
                onMove={moveItem}
              />
            ) : null}
            <div className="view-switch">
              <button className={homeView === "plan" ? "choice active" : "choice"} onClick={() => { setHomeView("plan"); setFlyToId(null); }}>2 хэмжээст</button>
              <button className={homeView === "dollhouse" ? "choice active" : "choice"} onClick={() => { setHomeView("dollhouse"); setFlyToId(null); setEditingId(null); }}>3 хэмжээст байр</button>
              {homeView === "room" ? (
                <>
                  {([
                    ["orbit", "Эргэн тойрон"],
                    ["top", "Дээрээс"],
                    ["walk", "Дотор"],
                  ] as [ViewMode, string][]).map(([id, label]) => (
                    <button key={id} className={view === id ? "choice active" : "choice"} onClick={() => setView(id)}>{label}</button>
                  ))}
                  <button className="choice" onClick={() => { setHomeView("dollhouse"); setEditingId(null); }}>Байр руу буцах</button>
                </>
              ) : null}
            </div>
          </div>
          <aside className="side form-stack">
            <h2>{homeView === "room" && editing ? editing.name : "Байрны дүн"}</h2>
            <div className="room-totals">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  className={selectedRoomId === room.id ? "choice active" : "choice"}
                  onClick={() => {
                    setSelectedRoomId(room.id);
                    if (homeView !== "plan") enterRoom(room.id);
                    setHomeView(homeView === "plan" ? "plan" : "dollhouse");
                  }}
                >
                  {room.name} · {formatMnt(roomTotal(room))}
                </button>
              ))}
            </div>
            <p>Бүхэл байр: {formatMnt(total)}</p>
            {homeView === "room" && editing ? (
              <>
                <p className="fine">Тавилгыг чирж зөөнө. Сонгоод эргүүлэх, солих, хасах боломжтой.</p>
                {selectedCatalog ? (
                  <div className="selected-card">
                    <strong>{selectedCatalog.name}</strong>
                    <span>{selectedCatalog.store} · {formatMnt(selectedCatalog.priceMnt)}</span>
                    <div className="actions">
                      <button className="ghost" onClick={() => rotateSelected(Math.PI / 12)}>Зүүн тийш эргүүлэх</button>
                      <button className="ghost" onClick={() => rotateSelected(-Math.PI / 12)}>Баруун тийш эргүүлэх</button>
                      <button
                        className="ghost"
                        onClick={() => {
                          patchEditing(editing.items.filter((item) => item.instanceId !== selectedItemId));
                          setSelectedItemId(null);
                        }}
                      >
                        Хасах
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="choice-row">
                  <button className={category === "all" ? "choice active" : "choice"} onClick={() => setCategory("all")}>Бүгд</button>
                  {(Object.keys(CATEGORY_LABEL) as Category[]).map((id) => (
                    <button key={id} className={category === id ? "choice active" : "choice"} onClick={() => setCategory(id)}>
                      {CATEGORY_LABEL[id]}
                    </button>
                  ))}
                </div>
                <div className="catalog">
                  {catalogView.map((item) => {
                    const href = safeStoreUrl(item.url);
                    return (
                      <article key={item.id} className="product">
                        <img src={assetPath(item.image)} alt={item.name} loading="lazy" />
                        <div>
                          <strong>{item.name}</strong>
                          <span>{item.store}</span>
                          <span>{formatMnt(item.priceMnt)}</span>
                          <span>{item.widthCm}×{item.depthCm}{item.heightCm ? `×${item.heightCm}` : ""} см</span>
                          <span className="fine">Үнэ өөрчлөгдсөн байж болно. {PRICE_COLLECTED_ON}-нд авсан үнэ.</span>
                          {href ? <a href={href} target="_blank" rel="noreferrer">Дэлгүүрийн хуудас</a> : null}
                          <div className="actions">
                            <button className="ghost" onClick={() => addItem(item)}>Нэмэх</button>
                            {selectedItem ? (
                              <button
                                className="ghost"
                                onClick={() =>
                                  patchEditing(editing.items.map((entry) => (entry.instanceId === selectedItem.instanceId ? { ...entry, catalogId: item.id } : entry)))
                                }
                              >
                                Солих
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p className="fine">3 хэмжээст байранд өрөөг дарвал камер тэр өрөө рүү орно. Тавилгыг тэнд засна.</p>
                {selectedRoom && homeView !== "room" ? (
                  <button className="primary" onClick={() => { setHomeView("dollhouse"); enterRoom(selectedRoom.id); }}>Сонгосон өрөөнд орох</button>
                ) : null}
              </>
            )}
            {editing?.type === "bath" ? <p className="fine">Ариун цэврийн өрөөнд жагсаалтад баталгаатай тоног төхөөрөмж одоогоор алга. Тавилгыг гараар нэмж болно.</p> : null}
            <div className="actions">
              <button className="primary" onClick={() => void saveApartment()}>Байрыг хадгалах</button>
              <button className="ghost" onClick={() => setStep("plan")}>Төлөвлөгөө засах</button>
            </div>
            <p className="fine">3D загвар: tevy, CC0. Гадаргуу: Poly Haven, CC0.</p>
          </aside>
        </section>
      ) : null}

      {step === "saved" ? (
        <section className="panel">
          <div className="form-stack">
            <label>
              Байрны нэр
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <button className="primary" onClick={() => void saveApartment()}>Одоогийн байрыг хадгалах</button>
          </div>
          <div className="gallery">
            {gallery.length === 0 ? <p>Хадгалсан байр одоогоор алга.</p> : null}
            {gallery.map((entry) => (
              <article key={entry.id} className="gallery-card">
                <img src={entry.thumb} alt={entry.title} />
                <strong>{entry.title}</strong>
                {entry.savedBy ? <span>Хадгалсан: {entry.savedBy}</span> : null}
                {entry.editedBy ? <span>Сүүлд зассан: {entry.editedBy}</span> : null}
                <div className="actions">
                  <button className="primary" onClick={() => void openApartment(entry.id)}>Нээх</button>
                  <button className="ghost" onClick={() => void deleteApartment(entry.id)}>Устгах</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
