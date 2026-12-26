import { T, random, tau, dust, graph, glowMap, sprite, smooth, line } from './kit.js';

function sun(scene) {
  const material = new T.ShaderMaterial({
    uniforms: { phase: { value: 0 } },
    vertexShader: `varying vec3 p;varying float rim;
 void main(){p=position;vec4 v=modelViewMatrix*vec4(position,1.);
 rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(-v.xyz)));
 gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec3 p;varying float rim;uniform float phase;
 float hash(vec3 v){v=fract(v*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float noise(vec3 v){
 vec3 a=floor(v),b=fract(v);b=b*b*(3.-2.*b);
 return mix(mix(mix(hash(a),hash(a+vec3(1,0,0)),b.x),mix(hash(a+vec3(0,1,0)),hash(a+vec3(1,1,0)),b.x),b.y),
 mix(mix(hash(a+vec3(0,0,1)),hash(a+vec3(1,0,1)),b.x),mix(hash(a+vec3(0,1,1)),hash(a+1.),b.x),b.y),b.z);}
 float field(vec3 x){float s=0.,w=.54;for(int i=0;i<6;i++){s+=w*noise(x);x=x*2.11+7.;w*=.53;}return s;}
 void main(){
 vec3 v=p*3.+vec3(cos(phase),sin(phase),0.);
 float a=field(v);
 float f=field(v*2.5+5.*a)+.2*noise(v*25.);
 float filaments=pow(1.-abs(sin(13.*a+f)),4.);
 vec3 c=mix(vec3(.31,.006,.003),vec3(1.,.28,.015),smoothstep(.28,.75,f));
 c+=vec3(1.,.79,.26)*(filaments*.66+smoothstep(.67,.91,f)+pow(rim,2.)*1.35);
 gl_FragColor=vec4(c,1.);}`
  });
  const sphere = new T.Mesh(new T.SphereGeometry(1.52, 80, 60), material);
  scene.add(sphere);
  const map = glowMap();
  sprite(scene, map, 0xff5508, 15, 0, 0, -0.5);
  sprite(scene, map, 0xff4104, 10);
  const rng = random(399);
  for (let i = 0; i < 200; i++) {
    const a = rng() * tau,
      b = rng() * 0.55 + 0.04,
      h = rng() ** 3 * 0.78 + 0.04;
    const path = Array.from({ length: 22 }, (_, j) => {
      const f = j / 21,
        r = 1.47 + Math.sin(f * Math.PI) * h;
      return new T.Vector3(Math.cos(a + b * f) * r, Math.sin(a + b * f) * r, (rng() - 0.5) * 0.07);
    });
    line(sphere, path, i % 4 === 0 ? 0xffc456 : 0xff5412, 0.45);
  }
  return sphere;
}
export function create(scene) {
  scene.background = new T.Color(0x060611);
  const stars = dust(scene, 10500, 0.07, 0xdcd7ff, 3, 48),
    star = sun(scene),
    map = glowMap();
  const nodes = [{ x: 0, y: 0, z: 0, opacity: 0 }],
    links = [],
    stations = [];
  const names = ['HELIOS', 'IO', 'KEPLER', 'AURORA', 'SAGAN', 'HALO', 'VOYAGER'];
  for (let i = 0; i < 7; i++) {
    const r = 2.5 + i * 0.74;
    const pos = (a) => new T.Vector3(r * Math.cos(a), r * Math.sin(a) * 0.72, r * Math.sin(a) * 0.5);
    line(
      scene,
      Array.from({ length: 257 }, (_, k) => pos((k * tau) / 256)),
      0x938bce,
      0.4
    );
    stations.push({ r, pos, glow: sprite(scene, map, 0xffbd44, 1) });
    nodes.push({ x: 0, y: 0, z: 0, radius: 5, shape: 'diamond', color: 0xffffff, text: names[i] });
    links.push({ from: 0, to: i + 1, bend: 0.12, width: 1.4, color: 0xf49241, arrow: 7 });
  }
  const layer = graph(scene, nodes, links);
  const wave = line(
    scene,
    Array.from(
      { length: 257 },
      (_, j) =>
        new T.Vector3(Math.cos((j * tau) / 256), 0.72 * Math.sin((j * tau) / 256), 0.5 * Math.sin((j * tau) / 256))
    ),
    0xffaa5b
  );
  const rays = links.map(() => sprite(scene, map, 0xffad42, 1.4));
  let selected = -1;
  return {
    layer,
    targets: names,
    targetIndex: (i) => i + 1,
    reset() {
      selected = -1;
    },
    act(hit, t, reduced) {
      selected = hit?.kind === 'node' ? hit.index - 1 : -1;
      return reduced ? 6 : 1;
    },
    frame(t) {
      stars.rotation.z = Math.cos((t * tau) / 12) * 0.05;
      star.material.uniforms.phase.value = (t * tau) / 12;
      star.rotation.z = (t * tau) / 12;
      const r = Math.max(0, t - 1) * 1.28;
      wave.scale.setScalar(r);
      wave.material.opacity = 0.78 * smooth(9, 7, t);
      let reached = 0;
      for (const [i, { pos, glow, r: radius }] of stations.entries()) {
        const angle = i * 2.37 + ((i % 2 ? 1 : -1) * tau * t) / 12;
        const node = nodes[i + 1];
        Object.assign(node, pos(angle));
        const u = r / radius,
          active = u >= 1 && t < 10;
        if (active) reached++;
        glow.position.copy(node);
        glow.material.opacity = active ? smooth(10, 8, t) * 0.86 : 0.12;
        links[i].opacity =
          (selected < 0 || selected === i ? 1 : 0.12) * (0.14 + 0.76 * smooth(0.5, 1.6, t) * smooth(10, 8, t));
        node.color = active ? 0xffb951 : 0xa4dcff;
        layer.sample(i, Math.min(1, u), rays[i].position);
        rays[i].visible = u > 0 && u < 1;
      }
      layer.update();
      return {
        distance: 17.7 - 3 * Math.sin((t * tau) / 12),
        tilt: 0.19 * Math.cos((t * tau) / 12),
        orbit: 0.16 * Math.sin((t * tau) / 12),
        labels: nodes.slice(1),
        story:
          selected < 0
            ? reached + ' of 7 stations received the flare.'
            : names[selected] + ' · Signal delay ' + (stations[selected].r / 1.28).toFixed(2) + ' seconds.'
      };
    }
  };
}
