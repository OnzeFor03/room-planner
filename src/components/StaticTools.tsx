"use client";

import { useEffect, useRef, useState } from "react";
import { STATIC_EXPORT } from "@/lib/asset";
import { exportPlans, importPlans, readBrowserKey, writeBrowserKey } from "@/lib/local-store";

export default function StaticTools() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!STATIC_EXPORT) return;
    setKey(readBrowserKey());
    setSaved(Boolean(readBrowserKey()));
  }, []);

  if (!STATIC_EXPORT) return null;

  async function downloadExport() {
    const payload = await exportPlans();
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "room-planner-plans.json";
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Хадгалсан өрөө, байр, зургийг файл болгон татлаа.");
  }

  async function importFile(file: File) {
    try {
      const payload = JSON.parse(await file.text()) as unknown;
      await importPlans(payload);
      window.dispatchEvent(new Event("room-planner-storage"));
      setNotice("Файлаас төлөвлөгөөг импортоллоо. Хадгалсан жагсаалтаас нээнэ үү.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Файлыг импортолж чадсангүй.");
    }
  }

  return (
    <section className="app-shell settings-panel panel">
      <div className="actions">
        <button className="ghost" onClick={() => setOpen((value) => !value)}>
          {open ? "Тохиргоог хаах" : "Тохиргоо"}
        </button>
        <button className="ghost" onClick={() => void downloadExport()}>Экспортлох</button>
        <button className="ghost" onClick={() => fileRef.current?.click()}>Импортлох</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
            event.target.value = "";
          }}
        />
      </div>
      {open ? (
        <div className="form-stack">
          <h2>xAI түлхүүр</h2>
          <p className="fine">
            Түлхүүр зөвхөн энэ төхөөрөмжийн хөтчийн санах ойд хадгалагдана. Сервер, GitHub болон бусад төхөөрөмж рүү илгээгдэхгүй. Зураг шинжлэх, бодит зураг шинэчлэх үед хөтөч түлхүүрийг шууд xAI рүү илгээнэ.
          </p>
          <label>
            xAI API түлхүүр
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </label>
          <div className="actions">
            <button
              className="primary"
              onClick={() => {
                writeBrowserKey(key);
                setSaved(Boolean(key.trim()));
                window.dispatchEvent(new Event("room-planner-key"));
                setNotice(key.trim() ? "Түлхүүрийг энэ төхөөрөмжид хадгаллаа." : "Түлхүүрийг устгалаа.");
              }}
            >
              Түлхүүрийг хадгалах
            </button>
            <button
              className="ghost"
              onClick={() => {
                writeBrowserKey("");
                setKey("");
                setSaved(false);
                window.dispatchEvent(new Event("room-planner-key"));
                setNotice("Түлхүүрийг энэ төхөөрөмжөөс устгалаа.");
              }}
            >
              Түлхүүрийг устгах
            </button>
          </div>
          <p className="fine">{saved ? "Энэ төхөөрөмжид түлхүүр хадгалагдсан байна." : "Түлхүүргүй үед хэмжээсийг гараар тохируулж, тавилгыг дүрмээр байрлуулна."}</p>
        </div>
      ) : null}
      {notice ? <p className="notice">{notice}</p> : null}
    </section>
  );
}
