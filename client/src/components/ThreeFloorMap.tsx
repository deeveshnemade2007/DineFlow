import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface FloorTableNode {
  id: string;
  tableNumber: number;
  label: string;
  posX: number;
  posY: number;
  widthUnits: number;
  heightUnits: number;
  occupancyStatus: string;
  prepStatus: string;
  serviceStatus: string;
  paymentStatus: string;
}

function resolveTableHex(t: FloorTableNode): number {
  if (t.serviceStatus === 'PENDING' || t.serviceStatus === 'IN_PROGRESS') return 0xa855f7; // Purple
  if (t.paymentStatus === 'BILL_PENDING') return 0x3b82f6; // Blue
  if (t.prepStatus === 'PREPARING' || t.prepStatus === 'NEW') return 0xf59e0b; // Yellow
  if (t.occupancyStatus === 'OCCUPIED') return 0xef4444; // Red
  if (t.occupancyStatus === 'RESERVED') return 0x64748b; // Grey
  return 0x22c55e; // Green
}

export function ThreeFloorMap({
  tables,
  selectedTableId,
  onSelectTable,
}: {
  tables: FloorTableNode[];
  selectedTableId?: string | null;
  onSelectTable: (tableId: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const w = container.clientWidth || 720;
    const h = container.clientHeight || 460;

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    camera.position.set(0, 12, 13);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xede9fe, 0.95));
    const keyLight = new THREE.DirectionalLight(0x22d3ee, 1.4);
    keyLight.position.set(8, 14, 10);
    scene.add(keyLight);

    const grid = new THREE.GridHelper(16, 16, 0x7c3aed, 0x1e293b);
    scene.add(grid);

    const meshToTableId = new Map<THREE.Object3D, string>();
    const clickableMeshes: THREE.Mesh[] = [];

    tables.forEach((t) => {
      const color = resolveTableHex(t);
      const isSelected = t.id === selectedTableId;
      const sx = Math.max(0.9, t.widthUnits * 0.72);
      const sz = Math.max(0.9, t.heightUnits * 0.72);
      const worldX = t.posX - 5.5 + sx * 0.5;
      const worldZ = t.posY - 5.5 + sz * 0.5;

      const geo = new THREE.BoxGeometry(sx, isSelected ? 0.65 : 0.45, sz);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: isSelected ? 0.55 : 0.25,
        roughness: 0.3,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(worldX, isSelected ? 0.4 : 0.25, worldZ);
      scene.add(mesh);
      meshToTableId.set(mesh, t.id);
      clickableMeshes.push(mesh);
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes);
      if (hits.length > 0) {
        const tableId = meshToTableId.get(hits[0].object);
        if (tableId) onSelectTable(tableId);
      }
    };
    renderer.domElement.addEventListener('click', onClick);

    let raf = 0;
    const renderLoop = () => {
      raf = requestAnimationFrame(renderLoop);
      renderer.render(scene, camera);
    };
    renderLoop();

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 720;
      const nh = container.clientHeight || 460;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [tables, selectedTableId, onSelectTable]);

  return <div ref={mountRef} className="h-[440px] w-full rounded-2xl border border-[#A78BFA]/20 bg-[#080C17]/80 cursor-pointer" />;
}
