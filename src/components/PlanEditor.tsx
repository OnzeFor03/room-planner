"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apartmentBounds, type AptRoom } from "@/lib/apartment";
import { getItem } from "@/lib/catalog";
import {
  addSharedOpening,
  magneticSnap,
  mergeRooms,
  moveOpening,
  placeOpening,
  removeOpening,
  resizeRoomEdge,
  rotateRoom90,
  separateIfOverlapping,
  sharedEdge,
  sharedEdges,
  splitRoom,
  type FitWarning,
} from "@/lib/plan-edit";
import type { Opening, WallId } from "@/lib/types";

export type PlanTool = "move" | "door" | "window" | "passage" | "split" | "merge";

type Props = {
  rooms: AptRoom[];
  selectedId: string | null;
  tool: PlanTool;
  reducedMotion: boolean;
  onSelect: (id: string | null) => void;
  onGestureStart: () => void;
  onChange: (rooms: AptRoom[], notice?: string, warnings?: FitWarning[]) => void;
};

const FILL: Record<string, string> = {
  living: "#f7f1e8",
  bedroom: "#f3eee6",
  kitchen: "#eef3f1",
  kids: "#f6efe4",
  office: "#f4f0ea",
  bath: "#e5eef0",
  corridor: "#f8f4ee",
  balcony: "#e8f0e6",
};

type Drag =
  | { kind: "move"; id: string; dx: number; dz: number; startX: number; startZ: number; attached: boolean }
  | { kind: "resize"; id: string; edge: WallId }
  | { kind: "opening"; roomId: string; openingId: string }
  | { kind: "split"; id: string; x: number; z: number };

function wallPoint(room: AptRoom, wall: WallId, offset: number) {
  if (wall === "north") return { x: room.x + offset * room.widthM, z: room.z };
  if (wall === "south") return { x: room.x + offset * room.widthM, z: room.z + room.depthM };
  if (wall === "west") return { x: room.x, z: room.z + offset * room.depthM };
  return { x: room.x + room.widthM, z: room.z + offset * room.depthM };
}

function openingColor(kind: Opening["kind"]) {
  if (kind === "window") return "#6f93a8";
  if (kind === "passage") return "#3f7d62";
  return "#8c5a3c";
}

export default function PlanEditor({ rooms, selectedId, tool, reducedMotion, onSelect, onGestureStart, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const roomsRef = useRef(rooms);
  const [draft, setDraft] = useState<AptRoom[] | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [mergeFrom, setMergeFrom] = useState<string | null>(null);
  const [splitLine, setSplitLine] = useState<{ x1: number; z1: number; x2: number; z2: number } | null>(null);
  const [magnet, setMagnet] = useState<string | null>(null);
  const shown = draft ?? rooms;
  roomsRef.current = shown;

  const bounds = useMemo(() => apartmentBounds(shown), [shown]);
  const frozenView = useRef<string | null>(null);
  const pad = 0.85;
  const liveView = `${bounds.minX - pad} ${bounds.minZ - pad} ${bounds.width + pad * 2} ${bounds.depth + pad * 2}`;
  const view = frozenView.current ?? liveView;
  const edges = useMemo(() => sharedEdges(shown), [shown]);

  useEffect(() => {
    if (!draft) return;
    if (!drag.current) setDraft(null);
  }, [rooms, draft]);

  function localPoint(event: React.PointerEvent | PointerEvent) {
    const svg = svgRef.current;
    if (!svg) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, z: local.y };
  }

  function commit(next: AptRoom[], notice?: string, warnings?: FitWarning[]) {
    setDraft(null);
    onChange(next, notice, warnings);
  }

  function replaceRoom(list: AptRoom[], room: AptRoom) {
    return list.map((entry) => (entry.id === room.id ? room : entry));
  }

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const current = drag.current;
      const point = localPoint(event);
      if (!current || !point) return;
      const list = roomsRef.current;
      if (current.kind === "move") {
        const room = list.find((entry) => entry.id === current.id);
        if (!room) return;
        let next = { ...room, x: point.x - current.dx, z: point.z - current.dz };
        const pulled = Math.hypot(next.x - current.startX, next.z - current.startZ);
        const snapped = magneticSnap(next, list, current.attached && pulled < 0.48 ? 0.5 : 0.34);
        if (snapped.attachedTo) {
          next = snapped.room;
          setMagnet(snapped.attachedTo);
        } else {
          setMagnet(null);
        }
        setDraft(replaceRoom(list, next));
        return;
      }
      if (current.kind === "resize") {
        const room = list.find((entry) => entry.id === current.id);
        if (!room) return;
        const world = current.edge === "west" || current.edge === "east" ? point.x : point.z;
        const resized = resizeRoomEdge(room, current.edge, world);
        setDraft(replaceRoom(list, resized.room));
        return;
      }
      if (current.kind === "opening") {
        setDraft(moveOpening(list, current.roomId, current.openingId, point));
        return;
      }
      if (current.kind === "split") {
        setSplitLine({ x1: current.x, z1: current.z, x2: point.x, z2: point.z });
      }
    };

    const up = (event: PointerEvent) => {
      const current = drag.current;
      const point = localPoint(event);
      const target = event.target;
      if (target instanceof Element && target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId);
      drag.current = null;
      frozenView.current = null;
      setMagnet(null);
      if (!current) return;
      const list = roomsRef.current;
      if (current.kind === "move") {
        const room = list.find((entry) => entry.id === current.id);
        if (!room) return;
        const snapped = magneticSnap(room, list);
        const nextRoom = snapped.attachedTo ? snapped.room : separateIfOverlapping(room, list);
        const attached = Boolean(snapped.attachedTo && sharedEdge(nextRoom, list.find((entry) => entry.id === snapped.attachedTo)!));
        const detached = current.attached && !attached;
        commit(
          replaceRoom(rooms, nextRoom),
          attached ? "Өрөөнүүд ханаараа нийллээ. Хуваалцсан ханан дээр хаалга эсвэл нээлттэй гарц нэмнэ үү." : detached ? "Өрөөг салгалаа." : undefined,
        );
        return;
      }
      if (current.kind === "resize") {
        const room = list.find((entry) => entry.id === current.id);
        if (!room) return;
        const original = rooms.find((entry) => entry.id === current.id) ?? room;
        const world = point ? (current.edge === "west" || current.edge === "east" ? point.x : point.z) : current.edge === "west" ? room.x : current.edge === "east" ? room.x + room.widthM : current.edge === "north" ? room.z : room.z + room.depthM;
        const resized = resizeRoomEdge(original, current.edge, world);
        commit(replaceRoom(rooms, resized.room), `${resized.room.name}: ${resized.room.areaM2.toFixed(1)} м²`, resized.warnings);
        return;
      }
      if (current.kind === "opening") {
        commit(list, "Нээлхийг зөөлөө.");
        return;
      }
      if (current.kind === "split" && point) {
        setSplitLine(null);
        const room = rooms.find((entry) => entry.id === current.id);
        if (!room) return;
        const dx = Math.abs(point.x - current.x);
        const dz = Math.abs(point.z - current.z);
        if (dx < 0.35 && dz < 0.35) {
          commit(rooms, "Хуваах ханыг өрөөн дээгүүр чирнэ үү.");
          return;
        }
        const axis = dz >= dx ? "x" : "z";
        const at = axis === "x" ? (current.x + point.x) / 2 : (current.z + point.z) / 2;
        const result = splitRoom(rooms, room.id, axis, at);
        if (!result) {
          commit(rooms, "Хуваасны дараа өрөө бүр дор хаяж 1.15 м байх ёстой.");
          return;
        }
        onSelect(result.newId);
        commit(result.rooms, "Өрөөг хоёр хуваалаа.", result.warnings);
      }
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [onChange, onSelect, rooms]);

  const selected = shown.find((room) => room.id === selectedId) ?? null;
  const selectedShared = selected ? shown.find((room) => room.id !== selected.id && sharedEdge(selected, room)) : null;

  return (
    <div className="plan-editor">
      <svg
        ref={svgRef}
        className="plan-svg"
        data-testid="plan-svg"
        viewBox={view}
        onPointerDown={() => {
          if (tool === "move") onSelect(null);
          setOpeningId(null);
        }}
      >
        <rect x={bounds.minX - pad} y={bounds.minZ - pad} width={bounds.width + pad * 2} height={bounds.depth + pad * 2} fill="#efe6db" />
        {shown.map((room) => (
          <g key={room.id} className={reducedMotion ? undefined : "plan-room"} data-testid="plan-room" data-room-id={room.id}>
            <rect
              x={room.x}
              y={room.z}
              width={room.widthM}
              height={room.depthM}
              fill={FILL[room.type] ?? "#fffaf6"}
              stroke={selectedId === room.id || magnet === room.id ? "#8c5a3c" : "#5c4638"}
              strokeWidth={selectedId === room.id ? 0.09 : 0.055}
              onPointerDown={(event) => {
                event.stopPropagation();
                const point = localPoint(event);
                if (!point) return;
                if (tool === "merge") {
                  if (!mergeFrom) {
                    setMergeFrom(room.id);
                    onSelect(room.id);
                    return;
                  }
                  if (mergeFrom === room.id) return;
                  onGestureStart();
                  const result = mergeRooms(rooms, mergeFrom, room.id);
                  setMergeFrom(null);
                  if (!result) {
                    onChange(rooms, "Хоёр өрөө тэгш өнцөгт болж нийлэхгүй байна.");
                    return;
                  }
                  onSelect(result.id);
                  onChange(result.rooms, "Хоёр өрөөг нэгтгэлээ.", result.warnings);
                  return;
                }
                onSelect(room.id);
                if (tool === "door" || tool === "window" || tool === "passage") {
                  onGestureStart();
                  const placed = placeOpening(rooms, room.id, point, tool);
                  if (!placed.openingId) {
                    onChange(rooms, "Нээлхийг хананд ойртуулж байрлуулна уу.");
                    return;
                  }
                  setOpeningId(placed.openingId);
                  onChange(placed.rooms, tool === "window" ? "Цонх нэмлээ." : tool === "passage" ? "Нээлттэй гарц нэмлээ." : "Хаалга нэмлээ.");
                  return;
                }
                if (tool === "split") {
                  onGestureStart();
                  frozenView.current = liveView;
                  drag.current = { kind: "split", id: room.id, x: point.x, z: point.z };
                  setSplitLine({ x1: point.x, z1: point.z, x2: point.x, z2: point.z });
                  return;
                }
                onGestureStart();
                frozenView.current = liveView;
                const attached = rooms.some((other) => other.id !== room.id && sharedEdge(room, other));
                drag.current = { kind: "move", id: room.id, dx: point.x - room.x, dz: point.z - room.z, startX: room.x, startZ: room.z, attached };
                (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
              }}
            />
            {room.items.map((placed) => {
              const item = getItem(placed.catalogId);
              if (!item) return null;
              const cx = room.x + room.widthM / 2 + placed.x;
              const cz = room.z + room.depthM / 2 + placed.z;
              return (
                <rect
                  key={placed.instanceId}
                  x={cx - item.widthCm / 200}
                  y={cz - item.depthCm / 200}
                  width={item.widthCm / 100}
                  height={item.depthCm / 100}
                  fill="rgba(140, 90, 60, 0.28)"
                  transform={`rotate(${(placed.rotation * 180) / Math.PI} ${cx} ${cz})`}
                  pointerEvents="none"
                />
              );
            })}
            <text x={room.x + 0.16} y={room.z + 0.38} fontSize={0.28} fill="#2b241f" pointerEvents="none">
              {room.name}
            </text>
            <text x={room.x + 0.16} y={room.z + 0.7} fontSize={0.22} fill="#6f645b" pointerEvents="none" data-testid="plan-area">
              {room.areaM2.toFixed(1)} м²
            </text>
            {room.analysis.openings.map((opening) => {
              const point = wallPoint(room, opening.wall, opening.offset);
              const horizontal = opening.wall === "north" || opening.wall === "south";
              const half = opening.widthM / 2;
              return (
                <g
                  key={opening.id}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    setOpeningId(opening.id);
                    onSelect(room.id);
                    onGestureStart();
                    frozenView.current = liveView;
                    drag.current = { kind: "opening", roomId: room.id, openingId: opening.id };
                  }}
                >
                  <line
                    x1={horizontal ? point.x - half : point.x}
                    y1={horizontal ? point.z : point.z - half}
                    x2={horizontal ? point.x + half : point.x}
                    y2={horizontal ? point.z : point.z + half}
                    stroke={openingColor(opening.kind)}
                    strokeWidth={openingId === opening.id ? 0.14 : 0.09}
                    strokeLinecap="round"
                  />
                  {opening.kind === "door" ? (
                    <path
                      d={
                        horizontal
                          ? `M ${point.x - half} ${point.z} A ${opening.widthM} ${opening.widthM} 0 0 1 ${point.x - half} ${point.z + (opening.wall === "north" ? opening.widthM : -opening.widthM)}`
                          : `M ${point.x} ${point.z - half} A ${opening.widthM} ${opening.widthM} 0 0 1 ${point.x + (opening.wall === "west" ? opening.widthM : -opening.widthM)} ${point.z - half}`
                      }
                      fill="none"
                      stroke="#8c5a3c"
                      strokeWidth={0.025}
                      pointerEvents="none"
                    />
                  ) : null}
                </g>
              );
            })}
          </g>
        ))}
        {selected && tool === "move"
          ? (["north", "south", "east", "west"] as WallId[]).map((edge) => {
              const horizontal = edge === "north" || edge === "south";
              const x = edge === "west" ? selected.x : edge === "east" ? selected.x + selected.widthM : selected.x + selected.widthM / 2;
              const z = edge === "north" ? selected.z : edge === "south" ? selected.z + selected.depthM : selected.z + selected.depthM / 2;
              return (
                <rect
                  key={edge}
                  data-testid={`resize-${edge}`}
                  x={x - (horizontal ? 0.42 : 0.22)}
                  y={z - (horizontal ? 0.22 : 0.42)}
                  width={horizontal ? 0.84 : 0.44}
                  height={horizontal ? 0.44 : 0.84}
                  rx={0.06}
                  fill="#8c5a3c"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    event.preventDefault();
                    onGestureStart();
                    frozenView.current = liveView;
                    drag.current = { kind: "resize", id: selected.id, edge };
                    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
                  }}
                />
              );
            })
          : null}
        {edges.map((edge) => {
          const room = shown.find((entry) => entry.id === edge.aId);
          if (!room) return null;
          const vertical = edge.aWall === "east" || edge.aWall === "west";
          const x = edge.aWall === "east" ? room.x + room.widthM : edge.aWall === "west" ? room.x : edge.start;
          const z = vertical ? edge.start : edge.aWall === "south" ? room.z + room.depthM : room.z;
          return (
            <line
              key={`${edge.aId}-${edge.bId}`}
              x1={x}
              y1={z}
              x2={vertical ? x : edge.end}
              y2={vertical ? edge.end : z}
              stroke="#8c5a3c"
              strokeWidth={0.045}
              pointerEvents="none"
            />
          );
        })}
        {splitLine ? <line x1={splitLine.x1} y1={splitLine.z1} x2={splitLine.x2} y2={splitLine.z2} stroke="#8c5a3c" strokeWidth={0.05} strokeDasharray="0.16 0.1" /> : null}
      </svg>
      <div className="plan-actions">
        <button
          className="ghost"
          data-testid="rotate-room"
          disabled={!selected}
          onClick={() => {
            if (!selected) return;
            onGestureStart();
            const rotated = rotateRoom90(selected);
            onChange(
              rooms.map((room) => (room.id === selected.id ? rotated.room : room)),
              "Өрөөг 90 градус эргүүллээ.",
              rotated.warnings,
            );
          }}
        >
          90° эргүүлэх
        </button>
        <button
          className="ghost"
          data-testid="add-shared-door"
          disabled={!selectedShared}
          onClick={() => {
            if (!selected) return;
            onGestureStart();
            onChange(addSharedOpening(rooms, selected.id, "door"), "Хуваалцсан хананд хаалга нэмлээ.");
          }}
        >
          Хаалга нэмэх
        </button>
        <button
          className="ghost"
          data-testid="add-shared-passage"
          disabled={!selectedShared}
          onClick={() => {
            if (!selected) return;
            onGestureStart();
            onChange(addSharedOpening(rooms, selected.id, "passage"), "Нээлттэй гарц нэмлээ.");
          }}
        >
          Гарц нэмэх
        </button>
        <button
          className="ghost"
          data-testid="remove-opening"
          disabled={!selected || !openingId}
          onClick={() => {
            if (!selected || !openingId) return;
            onGestureStart();
            onChange(removeOpening(rooms, selected.id, openingId), "Нээлхийг хаслаа.");
            setOpeningId(null);
          }}
        >
          Нээлхийг хасах
        </button>
      </div>
    </div>
  );
}
