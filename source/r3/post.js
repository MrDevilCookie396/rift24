// World post-processing: MSAA scene -> bloom -> filmic tone map (ACES), grade, vignette. Cards are drawn afterwards, untouched.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, tint: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1.08 }, exposure: { value: 1 }, vig: { value: .42 } },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 tint; uniform float sat,exposure,vig; varying vec2 v;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec3 c=texture2D(tDiffuse,v).rgb*exposure*tint; c=aces(c*.85);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat);
      vec2 d=v-.5; c*=1.-vig*smoothstep(.25,.85,length(d*vec2(1.05,1.15)));
      c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
      gl_FragColor=vec4(c,1.); }`,
};
export function makePost(renderer, scene, camera, tier) {
  if (tier < 1) return null;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: tier === 2 ? 4 : 0 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), tier === 2 ? .55 : .42, .55, .92); composer.addPass(bloom);
  const grade = new ShaderPass(GRADE); composer.addPass(grade);
  return { composer, bloom, grade,
    setSize(w, h, dpr) { composer.setPixelRatio(dpr); composer.setSize(w, h); },
    setLook(B) { grade.uniforms.tint.value.fromArray(B.grade); grade.uniforms.sat.value = B.sat; grade.uniforms.exposure.value = B.exposure; },
    render() { composer.render(); },
    dispose() { composer.dispose(); bloom.dispose(); rt.dispose(); grade.material.dispose(); } };
}
