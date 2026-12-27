import { useEffect, useRef } from 'react';
import * as T from 'three';

/** Prints set along a lens axis, built from the active project's thumbnails. */
export default function HeroScene({ frames }: { frames: string[] }) {
  const host = useRef<HTMLDivElement>(null);
  const key = frames.join('|');

  useEffect(() => {
    const el = host.current!;
    let gl: T.WebGLRenderer;
    try { gl = new T.WebGLRenderer({ antialias: true, alpha: true }); } catch { return; }
    gl.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    el.appendChild(gl.domElement);
    const scene = new T.Scene();
    scene.fog = new T.Fog(0x0a0a0b, 7, 18);
    const camera = new T.PerspectiveCamera(36, 1, 0.1, 40);
    const light = new T.DirectionalLight(0xfff1dc, 2.4);
    light.position.set(3, 5, 6);
    scene.add(new T.AmbientLight(0xffffff, 0.5), light);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const textures: T.Texture[] = [];
    const draw = () => gl.render(scene, camera);
    const loader = new T.TextureLoader();
    const prints: T.Group[] = [];

    for (let i = 0; i < 14; i++) {
      const print = new T.Group();
      const paper = new T.Mesh(new T.BoxGeometry(1.6, 1.12, 0.035), new T.MeshStandardMaterial({ color: 0xe9e2d3, roughness: 0.8 }));
      const face = new T.Mesh(new T.PlaneGeometry(1.5, 1.02), new T.MeshBasicMaterial({ color: 0x242426, toneMapped: false }));
      face.position.z = 0.02;
      const url = frames[i];
      if (url) textures.push(loader.load(url, (t) => {
        t.colorSpace = T.SRGBColorSpace;
        const img = t.image as HTMLImageElement;
        const r = img.width / img.height;
        face.scale.set(Math.min(1, r / 1.47), Math.min(1, 1.47 / r), 1);
        face.material.map = t;
        face.material.color.set(0xffffff);
        face.material.needsUpdate = true;
        draw();
      }));
      print.add(paper, face);
      const a = i * 0.9;
      print.position.set(Math.cos(a) * 2.5 + 1.2, Math.sin(a) * 1.25, -i * 0.65);
      print.rotation.set(Math.sin(a) * 0.08, -Math.cos(a) * 0.38, Math.sin(i * 2.3) * 0.04);
      prints.push(print);
      scene.add(print);
    }
    for (let i = 0; i < 6; i++) {
      const ring = new T.Mesh(new T.TorusGeometry(2.1 - i * 0.12, 0.008, 8, 96), new T.MeshStandardMaterial({ color: 0xc2ac86, metalness: 0.9, roughness: 0.3 }));
      ring.position.set(1.2, 0, -i * 1.7);
      scene.add(ring);
    }
    const dust = new T.BufferGeometry();
    dust.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: 1800 }, (_, i) => (Math.random() - 0.5) * (i % 3 === 2 ? 14 : 10)), 3));
    scene.add(new T.Points(dust, new T.PointsMaterial({ color: 0xede6d8, size: 0.012, transparent: true, opacity: 0.55 })));

    let px = 0, py = 0, frame = 0, visible = true;
    camera.position.set(0, 0.2, 6.2);
    const loop = (ms: number) => {
      prints.forEach((p, i) => { p.position.y += Math.sin(ms / 1800 + i) * 0.0006; });
      camera.position.x += (px * 0.7 - camera.position.x) * 0.04;
      camera.position.y += (0.2 - py * 0.4 - camera.position.y) * 0.04;
      camera.lookAt(0.5, 0, -2);
      draw();
      frame = visible && !still ? requestAnimationFrame(loop) : 0;
    };
    const resize = new ResizeObserver(() => {
      gl.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      camera.lookAt(0.5, 0, -2);
      draw();
    });
    resize.observe(el);
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(loop);
    });
    seen.observe(el);
    const move = (e: PointerEvent) => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; };
    addEventListener('pointermove', move, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      removeEventListener('pointermove', move);
      scene.traverse((o) => {
        const m = o as T.Mesh;
        m.geometry?.dispose();
        (m.material as T.Material | undefined)?.dispose();
      });
      textures.forEach((t) => t.dispose());
      gl.dispose();
      gl.domElement.remove();
    };
  }, [key]);

  return <div ref={host} aria-hidden="true" className="absolute inset-0" />;
}
