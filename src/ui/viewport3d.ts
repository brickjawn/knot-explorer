// The 3D view: tubes on a paper "desk", orbit controls, a soft
// contact shadow, and the Seifert surface. No spinners: whatever geometry
// exists is drawn at once and updated as relaxation frames arrive.

import {
  AmbientLight, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DirectionalLight,
  FrontSide, BackSide, Group, HemisphereLight, Mesh, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera,
  PlaneGeometry, Scene, ShadowMaterial, Sphere, TubeGeometry, Vector3, WebGLRenderer, Box3,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export const PALETTE = ["#1E3550", "#B5562D", "#6B7A3A", "#6E4A6B", "#2F6F73", "#8A6A2F", "#5B4B8A", "#3D3D3D"];

export interface DrawSpec {
  components: Float32Array[];
  colors: string[];
  /** Highlighted component strands drawn thinner (cable mode keeps the companion as a ghost). */
  ghost?: Float32Array[];
  surface?: { positions: Float32Array; indices: Uint32Array } | null;
  /** Re-fit the camera (new knot) rather than keep the user's view. */
  refit: boolean;
}

/** Quality and theme knobs. None of them changes the curve itself. */
export interface Look {
  pixelRatio: number;
  radial: number; // sides of the tube
  perPoint: number; // tube samples per curve point
  shadowMap: number;
  shadows: boolean;
  ghost: string;
  shadow: number; // ground shadow opacity
  surfaceFront: string;
  surfaceBack: string;
}

export class Viewport3D {
  readonly ok: boolean;
  private renderer!: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.05, 200);
  private controls!: OrbitControls;
  private knot = new Group();
  private ground!: Mesh;
  private key!: DirectionalLight;
  private raf = 0;
  private dirty = true;
  private tube = 0.075;
  private last: DrawSpec | null = null;
  private materials = new Map<string, MeshStandardMaterial>();
  private bottomInset = 0; // px covered by the phone sheet
  private lastSphere: Sphere | null = null;
  private look: Look = { pixelRatio: 2, radial: 14, perPoint: 5, shadowMap: 1024, shadows: true, ghost: "#8794A3", shadow: 0.13, surfaceFront: "#E9B48F", surfaceBack: "#9FB3C9" };

  constructor(private host: HTMLElement) {
    try {
      this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      this.ok = false;
      return;
    }
    this.ok = true;
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFSoftShadowMap;
    r.setClearColor(0x000000, 0);
    host.appendChild(r.domElement);

    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0, -7.5, 6.2);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.8;
    this.controls.addEventListener("change", () => (this.dirty = true));

    this.scene.add(new HemisphereLight(new Color("#fffaf0"), new Color("#d9cfbd"), 1.25));
    this.scene.add(new AmbientLight(0xffffff, 0.15));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-3, -2, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    key.shadow.bias = -0.0008;
    this.key = key;
    this.scene.add(key, key.target);
    const fill = new DirectionalLight(0xfff4e6, 0.45);
    fill.position.set(5, 4, 3);
    this.scene.add(fill);

    this.ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.13 }));
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.scene.add(this.knot);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const moved = this.controls.update();
      if (this.dirty || moved) {
        this.renderer.render(this.scene, this.camera);
        this.dirty = false;
      }
    };
    loop();
  }

  setLook(look: Look): void {
    if (!this.ok) {
      this.look = look;
      return;
    }
    const prev = this.look;
    this.look = look;
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, look.pixelRatio));
    r.shadowMap.enabled = look.shadows;
    this.key.castShadow = look.shadows;
    if (prev.shadowMap !== look.shadowMap) {
      this.key.shadow.mapSize.set(look.shadowMap, look.shadowMap);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.ground.visible = look.shadows;
    (this.ground.material as ShadowMaterial).opacity = look.shadow;
    // materials compiled for the old shadow setting must be rebuilt
    for (const m of this.materials.values()) m.needsUpdate = true;
    this.resize();
    if (this.last) this.draw({ ...this.last, refit: false });
  }

  /** Same geometry, new colours (a theme or palette change). */
  recolor(colors: string[]): void {
    if (this.last) this.draw({ ...this.last, colors, refit: false });
  }

  setTube(radius: number): void {
    this.tube = radius;
    if (this.last) this.draw({ ...this.last, refit: false });
  }

  private material(color: string, opacity = 1): MeshStandardMaterial {
    const k = `${color}|${opacity}`;
    let m = this.materials.get(k);
    if (!m) {
      m = new MeshStandardMaterial({ color: new Color(color), roughness: 0.48, metalness: 0.02, transparent: opacity < 1, opacity });
      this.materials.set(k, m);
    }
    return m;
  }

  private clear(): void {
    for (const c of [...this.knot.children]) {
      this.knot.remove(c);
      if (c instanceof Mesh) c.geometry.dispose();
    }
  }

  private tubeMesh(pts: Float32Array, radius: number, color: string, opacity = 1): Mesh {
    const m = pts.length / 3;
    const vecs: Vector3[] = [];
    for (let i = 0; i < m; i++) vecs.push(new Vector3(pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]));
    const curve = new CatmullRomCurve3(vecs, true, "centripetal");
    const geo = new TubeGeometry(curve, Math.min(2400, Math.max(64, m * this.look.perPoint)), radius, this.look.radial, true);
    const mesh = new Mesh(geo, this.material(color, opacity));
    mesh.castShadow = opacity === 1 && this.look.shadows;
    return mesh;
  }

  draw(spec: DrawSpec): void {
    if (!this.ok) return;
    this.last = spec;
    this.clear();
    const thin = spec.ghost && spec.ghost.length ? 0.55 : 1;
    spec.components.forEach((c, i) => this.knot.add(this.tubeMesh(c, this.tube * thin, spec.colors[i % spec.colors.length])));
    for (const g of spec.ghost ?? []) this.knot.add(this.tubeMesh(g, this.tube * 0.35, this.look.ghost, 0.35));
    if (spec.surface) {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(spec.surface.positions, 3));
      geo.setIndex(new BufferAttribute(spec.surface.indices, 1));
      geo.computeVertexNormals();
      const front = new MeshStandardMaterial({ color: this.look.surfaceFront, roughness: 0.8, transparent: true, opacity: 0.78, side: FrontSide });
      const back = new MeshStandardMaterial({ color: this.look.surfaceBack, roughness: 0.8, transparent: true, opacity: 0.78, side: BackSide });
      const a = new Mesh(geo, front), b = new Mesh(geo, back);
      a.renderOrder = b.renderOrder = -1;
      this.knot.add(a, b);
    }
    // seat the knot on the desk
    const box = new Box3().setFromObject(this.knot);
    if (!box.isEmpty()) {
      this.ground.position.z = box.min.z - 0.02;
      const sphere = box.getBoundingSphere(new Sphere());
      this.key.target.position.copy(sphere.center);
      const s = this.key.shadow.camera;
      const r = sphere.radius * 1.4;
      s.left = -r; s.right = r; s.top = r; s.bottom = -r; s.near = 0.1; s.far = 40;
      s.updateProjectionMatrix();
      this.key.position.set(sphere.center.x - 3, sphere.center.y - 2, sphere.center.z + 9);
      if (spec.refit) this.fit(sphere);
    }
    this.dirty = true;
  }

  /** Pixels at the bottom hidden by the phone sheet; the knot is centred in what remains. */
  setBottomInset(px: number): void {
    this.bottomInset = Math.max(0, px);
    this.resize();
    if (this.lastSphere) this.fit(this.lastSphere);
  }

  private fit(sphere: Sphere): void {
    this.lastSphere = sphere.clone();
    const h = this.host.clientHeight || 1;
    const visible = Math.max(0.35, (h - this.bottomInset) / (h + this.bottomInset));
    const fov = 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * visible);
    const aspect = Math.max(0.5, this.camera.aspect);
    const fitH = sphere.radius / Math.sin(fov / 2);
    const fitW = sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * aspect));
    const dist = Math.max(fitH, fitW) * 1.08;
    const dir = new Vector3(0, -0.77, 0.64).normalize();
    this.controls.target.copy(sphere.center);
    this.camera.position.copy(sphere.center).addScaledVector(dir, dist);
    this.controls.minDistance = dist * 0.35;
    this.controls.maxDistance = dist * 3;
    this.controls.update();
    this.dirty = true;
  }

  resize(): void {
    if (!this.ok) return;
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    const b = this.bottomInset;
    this.camera.aspect = w / (h + b);
    // render the lower window of a taller virtual frame, so the frame's centre
    // sits in the middle of the area above the sheet
    if (b > 0) this.camera.setViewOffset(w, h + b, 0, b, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
  }
}


