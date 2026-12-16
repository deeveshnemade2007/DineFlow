import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export function ThreeHeroScene() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(7.5, 6.2, 8.8);
    camera.lookAt(0, 0.4, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    // Midnight Neon Lighting
    const ambient = new THREE.AmbientLight(0xede9fe, 0.8);
    scene.add(ambient);

    const violetLight = new THREE.PointLight(0x7c3aed, 18, 25);
    violetLight.position.set(-4, 6, 3);
    scene.add(violetLight);

    const cyanLight = new THREE.PointLight(0x22d3ee, 16, 25);
    cyanLight.position.set(5, 5, -3);
    scene.add(cyanLight);

    // Floor Grid
    const grid = new THREE.GridHelper(18, 18, 0x7c3aed, 0x1e293b);
    grid.position.y = -0.05;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);

    // Procedural smart dining tables with neon status rings & QR beacons
    const tableConfigs = [
      { x: -3, z: -2.2, color: 0x22c55e },
      { x: 0, z: -2.2, color: 0x22d3ee },
      { x: 3, z: -2.2, color: 0xf59e0b },
      { x: -3, z: 1.8, color: 0x7c3aed },
      { x: 0, z: 1.8, color: 0x22d3ee },
      { x: 3, z: 1.8, color: 0xef4444 },
    ];

    const beacons: THREE.Mesh[] = [];
    const rings: THREE.Mesh[] = [];

    tableConfigs.forEach((cfg, idx) => {
      const tableGroup = new THREE.Group();
      tableGroup.position.set(cfg.x, 0, cfg.z);

      // Table Top
      const topGeo = new THREE.BoxGeometry(1.7, 0.14, 1.7);
      const topMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.55,
        roughness: 0.28,
        emissive: 0x131c2e,
      });
      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.position.y = 0.85;
      tableGroup.add(topMesh);

      // Pedestal
      const legGeo = new THREE.CylinderGeometry(0.14, 0.28, 0.85, 16);
      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.y = 0.42;
      tableGroup.add(leg);

      // Neon Floor Ring
      const ringGeo = new THREE.RingGeometry(1.05, 1.18, 36);
      const ringMat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      rings.push(ring);
      tableGroup.add(ring);

      // Floating QR Hologram Cube
      const beaconGeo = new THREE.OctahedronGeometry(0.24, 0);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 0.9,
        roughness: 0.15,
        metalness: 0.3,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = 1.45 + (idx % 2) * 0.12;
      beacons.push(beacon);
      tableGroup.add(beacon);

      group.add(tableGroup);
    });

    // Ambient Neon Particles
    const particleCount = 140;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = Math.random() * 6 + 0.3;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xa78bfa,
      size: 0.07,
      transparent: true,
      opacity: 0.75,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    let mouseX = 0;
    let mouseY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      mouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      mouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    container.addEventListener('pointermove', onPointerMove);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      group.rotation.y += (mouseX * 0.28 + Math.sin(t * 0.25) * 0.18 - group.rotation.y) * 0.04;
      group.rotation.x += (mouseY * 0.08 - group.rotation.x) * 0.04;

      beacons.forEach((b, i) => {
        b.rotation.y = t * 1.1 + i;
        b.position.y = 1.45 + Math.sin(t * 2 + i * 0.9) * 0.14;
      });

      rings.forEach((r, i) => {
        const s = 1 + Math.sin(t * 2.2 + i) * 0.04;
        r.scale.set(s, s, 1);
      });

      particles.rotation.y = t * 0.03;
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="h-full w-full min-h-[360px]" />;
}
