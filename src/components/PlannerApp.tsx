"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { STATIC_EXPORT, assetPath } from "@/lib/asset";
import { CATALOG, PRICE_COLLECTED_ON, catalogTotal, getItem, safeStoreUrl } from "@/lib/catalog";
import { collides, footprint } from "@/lib/geometry";
import { analyzeLocally, fileToDataUrl, thumbFromDataUrl } from "@/lib/photo";
import { defaultAnalysis, planLayout } from "@/lib/planner";
import {
  aiAvailable as readAiAvailable,
  analyzePhoto,
  listSavedDesigns,
  openRoomDesign,
  proposeRoomLayout,
  redesignRoom,
  removeRoomDesign,
  saveRoomDesign,
} from "@/lib/planner-api";
import type {
  CatalogItem,
  Category,
  DesignState,
  PlacedItem,
  RoomAnalysis,
  RoomType,
  StyleId,
  ViewMode,
} from "@/lib/types";
import {
  CATEGORY_LABEL,
  ROOM_TYPES,
  STYLES,
  formatMnt,
  roomSize,
} from "@/lib/types";

const RoomScene = dynamic(() => import("@/components/RoomScene"), {
  ssr: false,
  loading: () => <div className="scene-skeleton" />,
});

type Step = "photo" | "measure" | "style" | "furnish" | "photoai" | "saved";

const STEPS: { id: Step; label: string }[] = [
  { id: "photo", label: "Зураг" },
  { id: "measure", label: "Хэмжээс" },
  { id: "style", label: "Загвар" },
  { id: "furnish", label: "Тавилга" },
  { id: "photoai", label: "Шинэ зураг" },
  { id: "saved", label: "Хадгалсан" },
];

type GalleryItem = {
  id: string;
  title: string;
  roomType: string;
  updatedAt: string;
  savedBy: string;
  editedBy: string;
  thumb: string;
};

export default function PlannerApp({ onApartmentMode }: { onApartmentMode?: () => void }) {
  const [step, setStep] = useState<Step>("photo");
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [area, setArea] = useState("18");
  const [roomType, setRoomType] = useState<RoomType>("living");
  const [analysis, setAnalysis] = useState<RoomAnalysis>(defaultAnalysis());
  const [style, setStyle] = useState<StyleId>("scandi");
  const [items, setItems] = useState<PlacedItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("orbit");
  const [dropKey, setDropKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [aiAvailable, setAiAvailable] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [category, setCategory] = useState<Category | "all">("all");
  const [redesign, setRedesign] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [designId, setDesignId] = useState<string | null>(null);
  const [title, setTitle] = useState("Зочны өрөө");
  const fileRef = useRef<HTMLInputElement>(null);

  const areaM2 = Number(area);
  const size = roomSize(Number.isFinite(areaM2) ? areaM2 : 18, analysis.aspectRatio);
  const total = catalogTotal(items.map((item) => item.catalogId));
  const selected = items.find((item) => item.instanceId === selectedId) ?? null;
  const selectedCatalog = selected ? getItem(selected.catalogId) : undefined;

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

  const catalogView = useMemo(() => {
    return CATALOG.filter((item) => category === "all" || item.category === category);
  }, [category]);

  async function loadGallery() {
    setGallery(await listSavedDesigns());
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

  async function acceptPhoto(file: Blob, name: string) {
    setBusy("Зургийг бэлтгэж байна");
    try {
      const dataUrl = await fileToDataUrl(file);
      setPhoto(dataUrl);
      setPhotoName(name);
      setRedesign(null);
      setNotice("");
    } catch {
      setNotice("Зургийг уншиж чадсангүй. Өөр зураг оруулна уу.");
    } finally {
      setBusy(null);
    }
  }

  async function loadSample() {
    const response = await fetch(assetPath("/sample-room.jpg"));
    const blob = await response.blob();
    await acceptPhoto(blob, "Жишээ зураг");
  }

  async function goMeasure() {
    if (!photo || !Number.isFinite(areaM2) || areaM2 < 4 || areaM2 > 80) {
      setNotice("Өрөөний зураг болон 4-өөс 80 хүртэлх шалны талбайг оруулна уу.");
      return;
    }
    setBusy("Өрөөг шинжилж байна");
    setStep("measure");
    try {
      const local = await analyzeLocally(photo);
      setAnalysis(local);
      if (!aiAvailable) {
        setNotice(
          STATIC_EXPORT
            ? "Зураг шинжлэхийн тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу. Өнгө, гэрлийн чиглэлийг зургаас ойролцоогоор авлаа. Харьцаа болон таазны өндрийг гараар тохируулна уу."
            : "Зураг шинжлэх үйлчилгээ түлхүүр хүлээж байна. Өнгө, гэрлийн чиглэлийг зургаас ойролцоогоор авлаа. Харьцаа болон таазны өндрийг гараар тохируулна уу.",
        );
        return;
      }
      const data = await analyzePhoto(photo, areaM2);
      if (data.analysis) {
        setAnalysis({ ...data.analysis, source: "ai" });
        setNotice("Зургийг шинжиллээ. Харьцаа болон таазны өндрийг шаардлагатай бол засана уу.");
      } else {
        setNotice(data.error || "Шинжилгээ амжилтгүй боллоо. Хэмжээсийг гараар тохируулна уу.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function applyLayout() {
    setBusy("Тавилгыг байрлуулж байна");
    try {
      const data = await proposeRoomLayout({ areaM2, roomType, style, analysis });
      const next = data.items?.length ? data.items : planLayout({ areaM2, analysis, roomType, style });
      setItems(next);
      setDropKey((value) => value + 1);
      setSelectedId(null);
      setStep("furnish");
      setNotice(
        data.source === "ai"
          ? "Сонгосон загварт тохируулан тавилгыг байрлууллаа."
          : "Тавилгыг дүрэмд суурилсан төлөвлөгчөөр байрлууллаа. Явган зам, хаалга, цонхыг харгалзсан.",
      );
    } catch {
      const next = planLayout({ areaM2, analysis, roomType, style });
      setItems(next);
      setDropKey((value) => value + 1);
      setStep("furnish");
    } finally {
      setBusy(null);
    }
  }

  function moveItem(id: string, next: { x: number; z: number; rotation: number }) {
    setItems((current) => current.map((item) => (item.instanceId === id ? { ...item, ...next } : item)));
  }

  function rotateSelected(delta: number) {
    if (!selected || !selectedCatalog) return;
    const rotation = selected.rotation + delta;
    const others = items
      .filter((item) => item.instanceId !== selected.instanceId)
      .flatMap((item) => {
        const other = getItem(item.catalogId);
        if (!other || other.category === "rug" || selectedCatalog.category === "rug") return [];
        return [footprint(other, item)];
      });
    const tries = [
      { x: selected.x, z: selected.z },
      { x: selected.x * 0.82, z: selected.z * 0.82 },
      { x: selected.x * 0.6, z: selected.z * 0.6 },
      { x: 0, z: 0 },
    ];
    for (const pose of tries) {
      const candidate = footprint(selectedCatalog, { ...selected, ...pose, rotation });
      if (!collides(candidate, others, size.widthM, size.lengthM)) {
        moveItem(selected.instanceId, { ...pose, rotation });
        setNotice("");
        return;
      }
    }
    setNotice("Энэ байрлалд эргүүлэхэд зай хүрэлцэхгүй байна.");
  }

  function removeSelected() {
    if (!selectedId) return;
    setItems((current) => current.filter((item) => item.instanceId !== selectedId));
    setSelectedId(null);
  }

  function addItem(item: CatalogItem) {
    const pose = { x: 0, z: 0, rotation: 0 };
    const placed: PlacedItem = { instanceId: Math.random().toString(36).slice(2, 10), catalogId: item.id, ...pose };
    setItems((current) => [...current, placed]);
    setSelectedId(placed.instanceId);
    setStep("furnish");
  }

  function swapSelected(item: CatalogItem) {
    if (!selected) return;
    setItems((current) =>
      current.map((entry) => (entry.instanceId === selected.instanceId ? { ...entry, catalogId: item.id } : entry)),
    );
  }

  async function makeRedesign() {
    if (!photo) return;
    setStep("photoai");
    if (!aiAvailable) {
      setNotice(
        STATIC_EXPORT
          ? "AI-аар шинэчилсэн бодит зураг гаргахын тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу."
          : "AI-аар шинэчилсэн бодит зураг түлхүүр хүлээж байна. Түлхүүр нэмэгдсэний дараа энэ хэсэг ажиллана.",
      );
      return;
    }
    setBusy("Бодит зургийг шинэчилж байна");
    try {
      const data = await redesignRoom(photo, style, items.map((item) => item.catalogId));
      if (data.image) {
        setRedesign(data.image);
        setNotice("Сонгосон загвараар өрөөний бодит зургийг шинэчиллээ.");
      } else {
        setNotice(data.error || "Бодит зургийг үүсгэж чадсангүй.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function saveDesign() {
    if (!photo) {
      setNotice("Эхлээд өрөөний зургийг оруулна уу.");
      return;
    }
    setBusy("Хадгалж байна");
    try {
      const state: DesignState = { roomType, areaM2, analysis, style, items, photoName };
      const thumb = await thumbFromDataUrl(photo);
      const data = await saveRoomDesign({ id: designId, title, photo, thumb, state });
      if (!data.id) {
        setNotice(data.error || "Хадгалж чадсангүй.");
        return;
      }
      setDesignId(data.id);
      setNotice("Төлөвлөгөөг хадгаллаа. Дараа нь энэ жагсаалтаас нээж болно.");
      setStep("saved");
    } finally {
      setBusy(null);
    }
  }

  async function openDesign(id: string) {
    setBusy("Төлөвлөгөөг нээж байна");
    try {
      const data = await openRoomDesign(id);
      if (!data) return;
      setDesignId(data.id);
      setTitle(data.title);
      setPhoto(data.photo);
      setPhotoName(data.state.photoName || data.title);
      setRoomType(data.state.roomType);
      setArea(String(data.state.areaM2));
      setAnalysis(data.state.analysis);
      setStyle(data.state.style);
      setItems(data.state.items || []);
      setStep("furnish");
    } finally {
      setBusy(null);
    }
  }

  async function deleteDesign(id: string) {
    const error = await removeRoomDesign(id);
    if (error) {
      setNotice(error);
      return;
    }
    await loadGallery();
  }

  const showScene = step === "measure" || step === "style" || step === "furnish" || step === "photoai";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Хувийн хэрэглээ</p>
          <h1>Өрөөний төлөвлөгч</h1>
          <p className="lede">Баярмагнай, Уяа хоёрын гэрийн өрөөг хэмжиж, тавилга байрлуулна.</p>
        </div>
        <div className="total-card">
          <span>Сонгосон тавилгын нийт үнэ</span>
          <strong>{formatMnt(total)}</strong>
        </div>
      </header>

      {onApartmentMode ? (
        <div className="mode-switch">
          <button className="choice active">Нэг өрөө</button>
          <button className="choice" onClick={onApartmentMode}>Бүхэл байр</button>
        </div>
      ) : null}

      <nav className="steps" aria-label="Алхам">
        <span
          className="step-pill"
          style={{ transform: `translateX(${STEPS.findIndex((entry) => entry.id === step) * 100}%)` }}
        />
        {STEPS.map((entry) => (
          <button
            key={entry.id}
            className={entry.id === step ? "step active" : "step"}
            onClick={() => {
              if (entry.id === "photo" || entry.id === "saved" || photo) setStep(entry.id);
            }}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      {!aiAvailable ? (
        <p className="banner">
          {STATIC_EXPORT
            ? "Зураг шинжлэх болон бодит зураг үүсгэхийн тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу. Түлхүүргүй үед хэмжээсийг гараар тохируулж, тавилгыг дүрмээр байрлуулж болно."
            : "Зураг шинжлэх болон бодит зураг үүсгэх үйлчилгээ түлхүүр хүлээж байна. Хэмжээсийг гараар тохируулж, тавилгыг дүрмээр байрлуулж болно."}
        </p>
      ) : (
        <p className="banner">AI үйлчилгээ ашиглах үед оруулсан өрөөний зургийг шинжилгээ болон зураг шинэчлэлтэд илгээнэ.</p>
      )}
      {notice ? <p className="notice">{notice}</p> : null}
      {busy ? <div className="busy"><span />{busy}</div> : null}

      {step === "photo" ? (
        <section className="panel photo-panel">
          <div
            className="dropzone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file) void acceptPhoto(file, file.name);
            }}
          >
            {photo ? <img src={photo} alt="Оруулсан өрөөний зураг" /> : <p>Өрөөний зургийг энд оруулна уу.</p>}
          </div>
          <div className="form-stack">
            <label>
              Шалны талбай, м²
              <input value={area} onChange={(event) => setArea(event.target.value)} inputMode="decimal" />
            </label>
            <fieldset>
              <legend>Өрөөний төрөл</legend>
              <div className="choice-row">
                {ROOM_TYPES.map((entry) => (
                  <button
                    key={entry.id}
                    className={roomType === entry.id ? "choice active" : "choice"}
                    onClick={() => {
                      setRoomType(entry.id);
                      setTitle(entry.label);
                    }}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="actions">
              <button className="primary" onClick={() => fileRef.current?.click()}>Зураг оруулах</button>
              <button className="ghost" onClick={() => void loadSample()}>Жишээ зураг ашиглах</button>
              <button className="primary" onClick={() => void goMeasure()} disabled={!photo}>Үргэлжлүүлэх</button>
            </div>
            <p className="fine">Урт, өргөнийг оруулах шаардлагагүй. Талбайгаас өрөөний хэмжээг тооцно.</p>
            <p className="fine">Жишээ зураг: Paulo O, CC BY 2.0.</p>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void acceptPhoto(file, file.name);
              }}
            />
          </div>
        </section>
      ) : null}

      {showScene ? (
        <section className="workspace">
          <div className="scene-wrap">
            <RoomScene
              areaM2={areaM2}
              analysis={analysis}
              items={step === "measure" || step === "style" ? [] : items}
              selectedId={selectedId}
              view={view}
              dropKey={dropKey}
              reducedMotion={reducedMotion}
              onSelect={setSelectedId}
              onMove={moveItem}
            />
            <div className="view-switch">
              {([
                ["orbit", "Эргэн тойрон"],
                ["top", "Дээрээс"],
                ["walk", "Дотор"],
              ] as [ViewMode, string][]).map(([id, label]) => (
                <button key={id} className={view === id ? "choice active" : "choice"} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <aside className="side">
            {step === "measure" ? (
              <div className="form-stack">
                <h2>Тооцсон хэмжээс</h2>
                <p>Өргөн {size.widthM.toFixed(2)} м, урт {size.lengthM.toFixed(2)} м, талбай {areaM2.toFixed(1)} м².</p>
                <label>
                  Өрөөний харьцаа
                  <input
                    type="range"
                    min={0.7}
                    max={1.9}
                    step={0.01}
                    value={analysis.aspectRatio}
                    onChange={(event) => setAnalysis({ ...analysis, aspectRatio: Number(event.target.value) })}
                  />
                </label>
                <label>
                  Таазны өндөр, м
                  <input
                    type="range"
                    min={2.4}
                    max={3.2}
                    step={0.05}
                    value={analysis.ceilingM}
                    onChange={(event) => setAnalysis({ ...analysis, ceilingM: Number(event.target.value) })}
                  />
                </label>
                <p className="fine">Хана: {analysis.wallMaterial}. Шал: {analysis.floorMaterial}. Одоогийн төрх: {analysis.currentStyle}.</p>
                <div className="swatches">
                  <span style={{ background: analysis.wallColor }}>Хана</span>
                  <span style={{ background: analysis.floorColor }}>Шал</span>
                </div>
                <label>
                  Цонхны хана
                  <select
                    value={analysis.openings.find((opening) => opening.kind === "window")?.wall ?? "north"}
                    onChange={(event) => {
                      const wall = event.target.value as RoomAnalysis["lightFrom"];
                      setAnalysis({
                        ...analysis,
                        lightFrom: wall,
                        openings: analysis.openings.map((opening) =>
                          opening.kind === "window" ? { ...opening, wall } : opening,
                        ),
                      });
                    }}
                  >
                    <option value="north">Хойд</option>
                    <option value="south">Өмнөд</option>
                    <option value="east">Зүүн</option>
                    <option value="west">Баруун</option>
                  </select>
                </label>
                <button className="primary" onClick={() => setStep("style")}>Загвар сонгох</button>
              </div>
            ) : null}

            {step === "style" ? (
              <div className="form-stack">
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
                <button className="primary" onClick={() => void applyLayout()}>Тавилгыг байрлуулах</button>
              </div>
            ) : null}

            {step === "furnish" || step === "photoai" ? (
              <div className="form-stack">
                <h2>Тавилга</h2>
                <p className="fine">Тавилгыг чирж зөөнө. Сонгоод эргүүлэх, солих, хасах боломжтой. Хананд ойртоход наалдана.</p>
                {selectedCatalog ? (
                  <div className="selected-card">
                    <strong>{selectedCatalog.name}</strong>
                    <span>{selectedCatalog.store} · {formatMnt(selectedCatalog.priceMnt)}</span>
                    <div className="actions">
                      <button className="ghost" onClick={() => rotateSelected(Math.PI / 12)}>Зүүн тийш эргүүлэх</button>
                      <button className="ghost" onClick={() => rotateSelected(-Math.PI / 12)}>Баруун тийш эргүүлэх</button>
                      <button className="ghost" onClick={removeSelected}>Хасах</button>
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
                          <span>
                            {item.widthCm}×{item.depthCm}
                            {item.heightCm ? `×${item.heightCm}` : ""} см
                          </span>
                          <span className="fine">Үнэ өөрчлөгдсөн байж болно. {PRICE_COLLECTED_ON}-нд авсан үнэ.</span>
                          {href ? <a href={href} target="_blank" rel="noreferrer">Дэлгүүрийн хуудас</a> : null}
                          <div className="actions">
                            <button className="ghost" onClick={() => addItem(item)}>Нэмэх</button>
                            {selected ? <button className="ghost" onClick={() => swapSelected(item)}>Солих</button> : null}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
                {!aiAvailable ? (
                  <p className="banner">
                    {STATIC_EXPORT
                      ? "AI-аар шинэчилсэн бодит зураг гаргахын тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу."
                      : "AI-аар шинэчилсэн бодит зураг түлхүүр хүлээж байна. Түлхүүр нэмэгдсэний дараа сонгосон загвар, тавилгаар өрөөний зургийг шинэчилнэ."}
                  </p>
                ) : null}
                <div className="actions">
                  <button className="primary" onClick={() => void makeRedesign()}>AI-аар шинэчилсэн бодит зураг</button>
                  <button className="ghost" onClick={() => void saveDesign()}>Хадгалах</button>
                </div>
              </div>
            ) : null}

            {step === "photoai" ? (
              <div className="compare">
                {!aiAvailable ? (
                  <p className="banner">
                    {STATIC_EXPORT
                      ? "AI-аар шинэчилсэн бодит зураг гаргахын тулд тохиргоонд өөрийн xAI түлхүүрийг оруулна уу."
                      : "AI-аар шинэчилсэн бодит зураг түлхүүр хүлээж байна. Түлхүүр нэмэгдсэний дараа сонгосон загвар, тавилгаар өрөөний зургийг шинэчилнэ."}
                  </p>
                ) : null}
                {photo ? <img src={photo} alt="Анхны өрөөний зураг" /> : null}
                {redesign ? <img src={redesign} alt="Шинэчилсэн өрөөний зураг" /> : null}
              </div>
            ) : null}
          </aside>
        </section>
      ) : null}

      {step === "saved" ? (
        <section className="panel">
          <div className="form-stack">
            <label>
              Төлөвлөгөөний нэр
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <button className="primary" onClick={() => void saveDesign()}>Одоогийн төлөвлөгөөг хадгалах</button>
          </div>
          <div className="gallery">
            {gallery.length === 0 ? <p>Хадгалсан өрөө одоогоор алга.</p> : null}
            {gallery.map((entry) => (
              <article key={entry.id} className="gallery-card">
                <img src={entry.thumb} alt={entry.title} />
                <strong>{entry.title}</strong>
                {entry.savedBy ? <span>Хадгалсан: {entry.savedBy}</span> : null}
                {entry.editedBy ? <span>Сүүлд зассан: {entry.editedBy}</span> : null}
                <span>{new Date(entry.updatedAt).toLocaleString("mn-MN")}</span>
                <div className="actions">
                  <button className="primary" onClick={() => void openDesign(entry.id)}>Нээх</button>
                  <button className="ghost" onClick={() => void deleteDesign(entry.id)}>Устгах</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
