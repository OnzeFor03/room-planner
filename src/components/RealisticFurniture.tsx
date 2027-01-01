"use client";

import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { Component, Suspense, useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { KTX2Loader, type GLTFLoader } from "three-stdlib";
import { FurnitureModel } from "@/components/FurnitureModel";
import { assetPath } from "@/lib/asset";
import { fabricKind, modelUrl, woodKind } from "@/lib/models";
import type { CatalogItem } from "@/lib/types";
import { itemHeightM } from "@/lib/types";

const ktx2ByRenderer = new WeakMap<THREE.WebGLRenderer, KTX2Loader>();

function ktx2Loader(gl: THREE.WebGLRenderer) {
  const existing = ktx2ByRenderer.get(gl);
  if (existing) return existing;
  const loader = new KTX2Loader().setTranscoderPath(assetPath("/basis/")).detectSupport(gl);
  ktx2ByRenderer.set(gl, loader);
  return loader;
}

function extendGltf(gl: THREE.WebGLRenderer) {
  return (loader: GLTFLoader) => {
    loader.setKTX2Loader(ktx2Loader(gl));
  };
}

function tintMaterial(material: THREE.Material, item: CatalogItem) {
  const next = material.clone();
  const tint = new THREE.Color(item.tint || "#cbbba8");
  if ("color" in next && next.color instanceof THREE.Color) {
    const glass = "transmission" in next && Number((next as THREE.MeshPhysicalMaterial).transmission) > 0.2;
    if (!glass) next.color.lerp(tint, 0.42);
  }
  if (next instanceof THREE.MeshStandardMaterial) {
    const fabric = fabricKind(item);
    const wood = woodKind(item);
    if (fabric === "leather") {
      next.roughness = Math.min(next.roughness, 0.48);
      next.metalness = Math.max(next.metalness, 0.04);
    } else if (fabric === "velvet") {
      next.roughness = Math.max(next.roughness, 0.72);
      if (next instanceof THREE.MeshPhysicalMaterial) {
        next.sheen = 0.7;
        next.sheenRoughness = 0.45;
        next.sheenColor = tint.clone().offsetHSL(0, 0, 0.08);
      }
    } else if (fabric === "boucle" || fabric === "linen") {
      next.roughness = Math.max(next.roughness, 0.86);
    }
    if (wood && next.metalness < 0.2) {
      next.roughness = Math.min(Math.max(next.roughness, 0.38), 0.62);
    }
    next.envMapIntensity = 0.9;
  }
  return next;
}

function FittedModel({ item, url }: { item: CatalogItem; url: string }) {
  const gl = useThree((state) => state.gl);
  const gltf = useGLTF(url, false, true, extendGltf(gl));
  const target = useMemo(
    () => ({
      w: item.widthCm / 100,
      d: item.depthCm / 100,
      h: itemHeightM(item),
    }),
    [item],
  );

  const object = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = item.category !== "rug";
      mesh.receiveShadow = true;
      const source = mesh.material;
      mesh.material = Array.isArray(source)
        ? source.map((material) => tintMaterial(material, item))
        : tintMaterial(source, item);
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const modelLongIsX = size.x >= size.z;
    const targetLongIsX = target.w >= target.d;
    if (modelLongIsX !== targetLongIsX && Math.max(size.x, size.z) > 0.01) root.rotation.y = Math.PI / 2;

    const fitted = new THREE.Box3().setFromObject(root);
    const fittedSize = fitted.getSize(new THREE.Vector3());
    root.scale.set(
      target.w / Math.max(fittedSize.x, 0.001),
      target.h / Math.max(fittedSize.y, 0.001),
      target.d / Math.max(fittedSize.z, 0.001),
    );
    const placed = new THREE.Box3().setFromObject(root);
    const center = placed.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= placed.min.y;
    return root;
  }, [gltf.scene, item, target.d, target.h, target.w]);


  return <primitive object={object} />;
}

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function RealisticFurniture({ item }: { item: CatalogItem }) {
  const url = modelUrl(item);
  const fallback = <FurnitureModel item={item} />;
  if (!url) return fallback;
  return (
    <ModelBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <FittedModel item={item} url={url} />
      </Suspense>
    </ModelBoundary>
  );
}

export function preloadFurniture(items: CatalogItem[]) {
  const urls = new Set<string>();
  for (const item of items) {
    const url = modelUrl(item);
    if (url) urls.add(url);
  }
  urls.forEach((url) => useGLTF.preload(url, false, true));
}
